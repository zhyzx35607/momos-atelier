import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const host = process.env.APPROVALS_API_HOST || '127.0.0.1'
const port = Number(process.env.APPROVALS_API_PORT || 4174)
const dataFile = resolve(process.env.APPROVALS_DATA_FILE || '.data/commission-approvals.json')
const corsOrigin = process.env.APPROVALS_CORS_ORIGIN || '*'
const maxBodyLength = 128 * 1024
const maxDeliveryBodyLength = 20 * 1024 * 1024

function readRecords() {
  try {
    const parsed = JSON.parse(readFileSync(dataFile, 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

function writeRecords(records) {
  mkdirSync(dirname(dataFile), { recursive: true })
  const temporaryFile = `${dataFile}.tmp`
  writeFileSync(temporaryFile, JSON.stringify(records), 'utf8')
  renameSync(temporaryFile, dataFile)
}

function send(response, statusCode, value) {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Delivery-Editor-Key',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(value))
}

async function readBody(request, limit = maxBodyLength) {
  const declaredLength = Number(request.headers['content-length'])
  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    request.resume()
    throw new Error('请求内容过大')
  }
  const chunks = []
  let length = 0
  let tooLarge = false
  for await (const chunk of request) {
    length += chunk.length
    if (length > limit) tooLarge = true
    else if (!tooLarge) chunks.push(chunk)
  }
  if (tooLarge) throw new Error('请求内容过大')
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('请求内容格式无效')
  }
}

function validDelivery(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.projectId !== 'string' || !value.projectId.trim() || value.projectId.length > 160) return false
  if (typeof value.title !== 'string' || value.title.length > 160) return false
  if (typeof value.note !== 'string' || value.note.length > 4000) return false
  if (!Array.isArray(value.deliverables) || value.deliverables.length > 100) return false
  return value.deliverables.every(file => file && typeof file === 'object' &&
    typeof file.id === 'string' && file.id.length <= 160 &&
    typeof file.name === 'string' && file.name.length <= 300 &&
    typeof file.type === 'string' && file.type.length <= 200 &&
    typeof file.dataUrl === 'string' && file.dataUrl.length <= maxDeliveryBodyLength &&
    typeof file.title === 'string' && file.title.length <= 300 &&
    typeof file.note === 'string' && file.note.length <= 2000)
}

function getDeliveries(records) {
  if (!records.deliveries || typeof records.deliveries !== 'object' || Array.isArray(records.deliveries)) {
    records.deliveries = {}
  }
  return records.deliveries
}

function publicDelivery(delivery) {
  const visible = { ...delivery }
  delete visible.editorKey
  return visible
}

function cleanDeliveryGallery(input) {
  const gallery = { ...input }
  delete gallery.editorKey
  return gallery
}

function validDeliveryToken(token) {
  return /^[a-f0-9]{64}$/.test(token)
}

function validApproval(value) {
  return value &&
    typeof value === 'object' &&
    /^[a-z0-9-]{16,128}$/i.test(String(value.token || '')) &&
    typeof value.briefId === 'string' && value.briefId.length <= 160 &&
    value.quoteVersion?.id &&
    value.status === 'pending' &&
    typeof value.solution?.title === 'string' && value.solution.title.length <= 100 &&
    typeof value.solution?.description === 'string' && value.solution.description.length <= 2000
}

const server = createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    send(response, 204, {})
    return
  }

  if (request.method === 'GET' && request.url === '/health') {
    send(response, 200, { ok: true })
    return
  }

  if (request.method === 'POST' && request.url === '/api/deliveries') {
    try {
      const input = await readBody(request, maxDeliveryBodyLength)
      if (!validDelivery(input)) {
        send(response, 400, { error: '交付图库内容无效' })
        return
      }
      const records = readRecords()
      const deliveries = getDeliveries(records)
      const token = randomBytes(32).toString('hex')
      const delivery = {
        token,
        editorKey: randomBytes(32).toString('hex'),
        gallery: {
          ...cleanDeliveryGallery(input),
          projectId: input.projectId.trim(),
          title: input.title.trim() || '作品交付',
          published: true,
          updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : new Date().toISOString(),
        },
        createdAt: new Date().toISOString(),
        status: 'pending',
        feedback: '',
        submittedAt: '',
        submissions: [],
      }
      deliveries[token] = delivery
      writeRecords(records)
      send(response, 201, { delivery: publicDelivery(delivery), editorKey: delivery.editorKey })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  const deliveryRoute = request.url.match(/^\/api\/deliveries\/([^/?]+)(?:\/(feedback))?$/)
  if (deliveryRoute && ((request.method === 'GET' && (!deliveryRoute[2] || deliveryRoute[2] === 'feedback')) || request.method === 'PUT' && !deliveryRoute[2] || request.method === 'POST' && deliveryRoute[2] === 'feedback')) {
    let token
    try {
      token = decodeURIComponent(deliveryRoute[1])
    } catch {
      send(response, 404, { error: '找不到这份交付图库' })
      return
    }
    if (!validDeliveryToken(token)) {
      send(response, 404, { error: '找不到这份交付图库' })
      return
    }

    const records = readRecords()
    const deliveries = getDeliveries(records)
    const delivery = deliveries[token]
    if (!delivery) {
      send(response, 404, { error: '找不到这份交付图库' })
      return
    }

    if (request.method === 'GET') {
      if (deliveryRoute[2] === 'feedback') {
        send(response, 200, { feedback: {
          status: delivery.status,
          feedback: delivery.feedback,
          submittedAt: delivery.submittedAt,
          submissions: delivery.submissions,
        } })
        return
      }
      send(response, 200, { delivery: publicDelivery(delivery) })
      return
    }

    if (request.method === 'PUT') {
      if (request.headers['x-delivery-editor-key'] !== delivery.editorKey) {
        send(response, 403, { error: '只有交付图库创建者可以更新内容' })
        return
      }
      try {
        const input = await readBody(request, maxDeliveryBodyLength)
        if (!validDelivery(input)) {
          send(response, 400, { error: '交付图库内容无效' })
          return
        }
        const latestRecords = readRecords()
        const latestDeliveries = getDeliveries(latestRecords)
        const latestDelivery = latestDeliveries[token]
        if (!latestDelivery) {
          send(response, 404, { error: '找不到这份交付图库' })
          return
        }
        const updated = {
          ...latestDelivery,
          gallery: {
            ...cleanDeliveryGallery(input),
            projectId: input.projectId.trim(),
            title: input.title.trim() || '作品交付',
            published: true,
            updatedAt: new Date().toISOString(),
          },
        }
        latestDeliveries[token] = updated
        writeRecords(latestRecords)
        send(response, 200, { delivery: publicDelivery(updated) })
      } catch (error) {
        send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
      }
      return
    }

    try {
      const { decision, feedback = '' } = await readBody(request, maxDeliveryBodyLength)
      if (!['approved', 'changes-requested'].includes(decision)) {
        send(response, 400, { error: '请选择确认成品或提交修改意见' })
        return
      }
      const note = String(feedback).trim()
      if (decision === 'changes-requested' && !note) {
        send(response, 400, { error: '请先填写希望调整的内容' })
        return
      }
      if (note.length > 1200) {
        send(response, 400, { error: '反馈内容不能超过 1200 个字符' })
        return
      }
      const latestRecords = readRecords()
      const latestDeliveries = getDeliveries(latestRecords)
      const latestDelivery = latestDeliveries[token]
      if (!latestDelivery) {
        send(response, 404, { error: '找不到这份交付图库' })
        return
      }
      const submission = { decision, feedback: note, submittedAt: new Date().toISOString() }
      const updated = {
        ...latestDelivery,
        status: decision,
        feedback: note,
        submittedAt: submission.submittedAt,
        submissions: [...(latestDelivery.submissions || []), submission],
      }
      latestDeliveries[token] = updated
      writeRecords(latestRecords)
      send(response, 200, { delivery: publicDelivery(updated) })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  const route = request.url.match(/^\/api\/approvals\/([^/]+)(?:\/(decision))?$/)
  if (request.method === 'POST' && request.url === '/api/approvals') {
    try {
      const approval = await readBody(request)
      if (!validApproval(approval)) {
        send(response, 400, { error: '方案确认记录无效' })
        return
      }
      const records = readRecords()
      if (records[approval.token]) {
        send(response, 409, { error: '分享记录已存在' })
        return
      }
      records[approval.token] = approval
      writeRecords(records)
      send(response, 201, { approval })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  if (!route) {
    send(response, 404, { error: '找不到此接口' })
    return
  }

  const token = decodeURIComponent(route[1])
  if (!/^[a-z0-9-]{16,128}$/i.test(token)) {
    send(response, 404, { error: '找不到这份方案确认页面' })
    return
  }

  const records = readRecords()
  const approval = records[token]
  if (!approval) {
    send(response, 404, { error: '找不到这份方案确认页面' })
    return
  }

  if (request.method === 'GET' && !route[2]) {
    send(response, 200, { approval })
    return
  }

  if (request.method === 'POST' && route[2] === 'decision') {
    try {
      if (approval.status !== 'pending') {
        send(response, 409, { error: '此确认链接已失效，请联系画师获取最新链接。' })
        return
      }
      const { decision, note = '' } = await readBody(request)
      if (!['approved', 'change-requested'].includes(decision)) {
        send(response, 400, { error: '请选择确认方案或提交修改意见' })
        return
      }
      const changeRequest = String(note).trim()
      if (decision === 'change-requested' && !changeRequest) {
        send(response, 400, { error: '请先填写希望调整的内容。' })
        return
      }
      if (changeRequest.length > 1200) {
        send(response, 400, { error: '修改意见不能超过 1200 个字符。' })
        return
      }
      const updated = {
        ...approval,
        status: decision,
        decisionAt: new Date().toISOString(),
        changeRequest: decision === 'change-requested' ? changeRequest : '',
      }
      records[token] = updated
      writeRecords(records)
      send(response, 200, { approval: updated })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  send(response, 404, { error: '找不到此接口' })
})

server.listen(port, host, () => {
  process.stdout.write(`委托方案确认 API 已启动：http://${host}:${port}\n`)
})
