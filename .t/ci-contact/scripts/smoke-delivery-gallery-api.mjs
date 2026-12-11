import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { request } from 'node:http'
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const temporaryDirectory = join(root, '.tmp', `delivery-gallery-api-${process.pid}`)
mkdirSync(temporaryDirectory, { recursive: true })

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolveListen, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolveListen)
  })
  const { port } = probe.address()
  await new Promise((resolveClose, reject) => probe.close(error => error ? reject(error) : resolveClose()))
  return port
}

const port = await unusedPort()
const baseUrl = `http://127.0.0.1:${port}`
const dataFile = join(temporaryDirectory, 'records.json')
const server = spawn(process.execPath, ['scripts/commission-approvals-api.mjs'], {
  cwd: root,
  env: {
    ...process.env,
    APPROVALS_API_HOST: '127.0.0.1',
    APPROVALS_API_PORT: String(port),
    APPROVALS_DATA_FILE: dataFile,
    APPROVALS_CORS_ORIGIN: '*',
  },
  stdio: 'ignore',
})

try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`API server exited with code ${server.exitCode}`)
    try {
      const response = await fetch(`${baseUrl}/health`)
      if (response.ok) {
        ready = true
        break
      }
    } catch {
      await new Promise(resolveWait => setTimeout(resolveWait, 100))
    }
  }
  assert.ok(ready, 'API server starts')

  const preflightResponse = await fetch(`${baseUrl}/api/deliveries/example`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'content-type,x-delivery-editor-key',
    },
  })
  assert.equal(preflightResponse.status, 204)
  assert.match(preflightResponse.headers.get('access-control-allow-headers') || '', /x-delivery-editor-key/i,
    'Browser preflight permits creator-authenticated gallery updates')

  const gallery = {
    projectId: 'delivery-api-smoke',
    title: '交付 API 冒烟图库',
    note: '请查看最终成品。',
    deliverables: [{
      id: 'final-artwork',
      name: 'final.svg',
      type: 'image/svg+xml',
      size: 38,
      dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
      versionId: 'v1',
      versionLabel: '最终稿',
      title: '最终成品',
      note: '可用于个人收藏。',
    }],
  }
  const createdResponse = await fetch(`${baseUrl}/api/deliveries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(gallery),
  })
  assert.equal(createdResponse.status, 201)
  const { delivery: created, editorKey } = await createdResponse.json()
  assert.match(created.token, /^[a-f0-9]{64}$/)
  assert.match(editorKey, /^[a-f0-9]{64}$/)
  assert.equal('editorKey' in created, false, 'Creator key is returned separately from the public delivery')
  assert.equal(created.gallery.projectId, gallery.projectId)
  assert.equal(created.gallery.deliverables[0].dataUrl, gallery.deliverables[0].dataUrl)
  assert.deepEqual(created.submissions, [])

  const shareUrl = `${baseUrl}/api/deliveries/${created.token}`
  const publicResponse = await fetch(shareUrl)
  assert.equal(publicResponse.status, 200)
  const publicDelivery = (await publicResponse.json()).delivery
  assert.equal(publicDelivery.token, created.token)
  assert.equal('editorKey' in publicDelivery, false, 'Public gallery reads never reveal the creator key')

  const changeResponse = await fetch(`${shareUrl}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'changes-requested', feedback: '请稍微调亮背景。' }),
  })
  assert.equal(changeResponse.status, 200)
  const { delivery: changed } = await changeResponse.json()
  assert.equal(changed.status, 'changes-requested')
  assert.equal(changed.submissions.length, 1)
  assert.equal('editorKey' in changed, false, 'Client feedback responses never reveal the creator key')

  const updatedGallery = { ...gallery, title: '更新后的交付图库' }
  const missingKeyUpdate = await fetch(shareUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updatedGallery),
  })
  assert.equal(missingKeyUpdate.status, 403, 'The public share token cannot update gallery contents')
  const incorrectKeyUpdate = await fetch(shareUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Delivery-Editor-Key': '0'.repeat(64) },
    body: JSON.stringify(updatedGallery),
  })
  assert.equal(incorrectKeyUpdate.status, 403, 'An incorrect creator key cannot update gallery contents')
  const updateResponse = await fetch(shareUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Delivery-Editor-Key': editorKey },
    body: JSON.stringify(updatedGallery),
  })
  assert.equal(updateResponse.status, 200)
  const { delivery: updated } = await updateResponse.json()
  assert.equal('editorKey' in updated, false, 'Update responses omit the creator key')
  assert.equal(updated.gallery.title, updatedGallery.title)
  assert.equal(updated.status, 'changes-requested')
  assert.equal(updated.submissions.length, 1, 'Gallery edits retain submitted feedback')

  const approvalResponse = await fetch(`${shareUrl}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', feedback: '确认成品。' }),
  })
  assert.equal(approvalResponse.status, 200)
  const { delivery: approved } = await approvalResponse.json()
  assert.equal(approved.status, 'approved')
  assert.equal(approved.submissions.length, 2)
  assert.equal(approved.submissions[0].decision, 'changes-requested')
  assert.equal(approved.submissions[1].decision, 'approved')
  assert.ok(approved.submissions.every(entry => entry.submittedAt))

  const feedbackResponse = await fetch(`${shareUrl}/feedback`)
  assert.equal(feedbackResponse.status, 200)
  const feedback = await feedbackResponse.json()
  assert.equal(feedback.feedback.status, 'approved')
  assert.equal(feedback.feedback.submissions.length, 2)
  assert.equal('gallery' in feedback, false, 'Feedback polling omits gallery file data')

  const readOnlyGallery = {
    ...gallery,
    clientName: '小满',
    deliveryDate: '2026-12-11',
    quoteInfo: '已确认报价：人民币 1,200 元',
    readOnly: true,
  }
  const delayedFeedback = request(`${shareUrl}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Expect: '100-continue' },
  })
  const delayedResponse = new Promise((resolveResponse, reject) => {
    delayedFeedback.once('response', resolveResponse)
    delayedFeedback.once('error', reject)
  })
  await new Promise((resolveContinue, reject) => {
    delayedFeedback.once('continue', resolveContinue)
    delayedFeedback.once('error', reject)
    delayedFeedback.flushHeaders()
  })
  const readOnlyResponse = await fetch(shareUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Delivery-Editor-Key': editorKey },
    body: JSON.stringify(readOnlyGallery),
  })
  assert.equal(readOnlyResponse.status, 200)
  delayedFeedback.end(JSON.stringify({ decision: 'approved', feedback: '不应写入' }))
  const rejectedDelayedResponse = await delayedResponse
  rejectedDelayedResponse.resume()
  assert.equal(rejectedDelayedResponse.statusCode, 403, 'Enabling read-only access also rejects in-flight client writes')
  const restoredGallery = (await (await fetch(shareUrl)).json()).delivery.gallery
  for (const field of ['clientName', 'deliveryDate', 'quoteInfo', 'readOnly']) {
    assert.equal(restoredGallery[field], readOnlyGallery[field], `Shared gallery retains ${field}`)
  }
  const readOnlyFeedbackResponse = await fetch(`${shareUrl}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', feedback: '不应写入' }),
  })
  assert.equal(readOnlyFeedbackResponse.status, 403, 'A read-only delivery rejects client writes')
  const unchanged = (await (await fetch(shareUrl)).json()).delivery
  assert.equal(unchanged.submissions.length, 2, 'Rejected client writes leave the delivery unchanged')

  const unknownResponse = await fetch(`${baseUrl}/api/deliveries/${'0'.repeat(64)}`)
  assert.equal(unknownResponse.status, 404)
  process.stdout.write('Delivery gallery API smoke passed: create, share, update, metadata, read-only access, and legacy feedback.\n')
} finally {
  server.kill('SIGTERM')
  rmSync(temporaryDirectory, { recursive: true, force: true })
}
