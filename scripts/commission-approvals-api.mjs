import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const host = process.env.APPROVALS_API_HOST || '127.0.0.1'
const port = Number(process.env.APPROVALS_API_PORT || 4174)
const dataFile = resolve(process.env.APPROVALS_DATA_FILE || '.data/commission-approvals.json')
const corsOrigin = process.env.APPROVALS_CORS_ORIGIN || '*'
const maxBodyLength = 128 * 1024
const maxIntakeAnswersBodyLength = 1024 * 1024
const maxDeliveryBodyLength = 20 * 1024 * 1024
const clientPortalProgressLimits = {
  currentStage: 160,
  progressDescription: 2000,
  nextStep: 500,
}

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
    'Access-Control-Allow-Headers': 'Content-Type, X-Client-Portal-Editor-Key, X-Delivery-Editor-Key, X-Intake-Editor-Key, X-Proof-Gallery-Editor-Key',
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
    const error = new Error('请求内容过大')
    error.statusCode = 413
    throw error
  }
  const chunks = []
  let length = 0
  let tooLarge = false
  for await (const chunk of request) {
    length += chunk.length
    if (length > limit) tooLarge = true
    else if (!tooLarge) chunks.push(chunk)
  }
  if (tooLarge) {
    const error = new Error('请求内容过大')
    error.statusCode = 413
    throw error
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    const error = new Error('请求内容格式无效')
    error.statusCode = 400
    throw error
  }
}

function sendClientPortalError(response, error) {
  const statusCode = error.statusCode || 500
  const message = statusCode === 500 ? '委托共享记录暂时无法保存' : error.message
  send(response, statusCode, { error: message })
}

function validDelivery(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.projectId !== 'string' || !value.projectId.trim() || value.projectId.length > 160) return false
  if (typeof value.title !== 'string' || value.title.length > 160) return false
  if (typeof value.note !== 'string' || value.note.length > 4000) return false
  if (value.clientName !== undefined && (typeof value.clientName !== 'string' || value.clientName.length > 100)) return false
  if (value.deliveryDate !== undefined && (typeof value.deliveryDate !== 'string' || !/^$|^\d{4}-\d{2}-\d{2}$/.test(value.deliveryDate))) return false
  if (value.quoteInfo !== undefined && (typeof value.quoteInfo !== 'string' || value.quoteInfo.length > 2000)) return false
  if (value.readOnly !== undefined && typeof value.readOnly !== 'boolean') return false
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
  const visible = { ...delivery, gallery: cleanDeliveryGallery(delivery.gallery) }
  delete visible.editorKey
  return visible
}

function cleanDeliveryGallery(input) {
  const gallery = {
    ...input,
    clientName: typeof input.clientName === 'string' ? input.clientName : '',
    deliveryDate: typeof input.deliveryDate === 'string' ? input.deliveryDate : '',
    quoteInfo: typeof input.quoteInfo === 'string' ? input.quoteInfo : '',
    readOnly: input.readOnly === true,
  }
  delete gallery.editorKey
  const timestamp = Date.parse(gallery.updatedAt)
  gallery.updatedAt = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : new Date().toISOString()
  let finalMarked = false
  gallery.deliverables = (gallery.deliverables || []).map(file => {
    const submittedAt = Date.parse(file.submittedAt || gallery.updatedAt)
    const isFinal = file.isFinal === true && !finalMarked
    if (isFinal) finalMarked = true
    return {
      ...file,
      submittedAt: Number.isFinite(submittedAt) ? new Date(submittedAt).toISOString() : gallery.updatedAt,
      isFinal,
    }
  })
  return gallery
}

function validDeliveryToken(token) {
  return /^[a-f0-9]{64}$/.test(token)
}

function validProofGalleryToken(token) {
  return /^[a-f0-9]{64}$/.test(token)
}

function validProofGalleryInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.projectId !== 'string' || !value.projectId.trim() || value.projectId.length > 160) return false
  if (typeof value.title !== 'string' || value.title.length > 160) return false
  if (!Array.isArray(value.files) || value.files.length < 1 || value.files.length > 100) return false

  const ids = new Set()
  return value.files.every(file => {
    if (!file || typeof file !== 'object' || Array.isArray(file)) return false
    if (typeof file.id !== 'string' || !file.id.trim() || file.id.length > 160 || ids.has(file.id)) return false
    ids.add(file.id)
    return typeof file.name === 'string' && file.name.length > 0 && file.name.length <= 300 &&
      typeof file.type === 'string' && file.type.length <= 200 &&
      Number.isSafeInteger(file.size) && file.size >= 0 && file.size <= maxDeliveryBodyLength &&
      typeof file.dataUrl === 'string' && file.dataUrl.startsWith('data:') && file.dataUrl.length <= maxDeliveryBodyLength
  })
}

function getProofGalleries(records) {
  if (!records.proofGalleries || typeof records.proofGalleries !== 'object' || Array.isArray(records.proofGalleries)) {
    records.proofGalleries = {}
  }
  return records.proofGalleries
}

function publicProofGallery(gallery) {
  return {
    token: gallery.token,
    projectId: gallery.projectId,
    title: gallery.title,
    files: gallery.files,
    feedback: gallery.feedback,
    createdAt: gallery.createdAt,
  }
}

function validProofGalleryFeedback(value) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.artworkId === 'string' && value.artworkId.trim().length > 0 && value.artworkId.length <= 160 &&
    ['liked', 'changes-requested', 'selected', 'none'].includes(value.status)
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

function validIntake(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.briefId !== 'string' || !value.briefId.trim() || value.briefId.length > 160) return false
  if (typeof value.clientName !== 'string' || value.clientName.length > 100) return false
  if (typeof value.artworkType !== 'string' || value.artworkType.length > 100) return false
  if (!Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 30) return false

  const ids = new Set()
  return value.questions.every(question => {
    if (!question || typeof question !== 'object' || Array.isArray(question)) return false
    if (typeof question.id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(question.id)) return false
    if (ids.has(question.id)) return false
    ids.add(question.id)
    return typeof question.label === 'string' && question.label.trim().length > 0 && question.label.length <= 200 &&
      ['text', 'textarea'].includes(question.type) &&
      (question.required === undefined || typeof question.required === 'boolean')
  })
}

function publicIntake(intake) {
  return {
    briefId: intake.briefId,
    clientName: intake.clientName,
    artworkType: intake.artworkType,
    questions: intake.questions,
    submittedAt: intake.submittedAt || '',
    status: intake.submittedAt ? 'submitted' : 'pending',
  }
}

function ownerIntake(intake) {
  return { ...publicIntake(intake), answers: intake.answers || {}, notes: intake.notes || '' }
}

function validIntakeAnswers(answers, questions) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false
  const questionIds = new Set(questions.map(question => question.id))
  if (Object.keys(answers).some(id => !questionIds.has(id))) return false
  return questions.every(question => {
    const answer = answers[question.id] ?? ''
    const limit = question.type === 'text' ? 1000 : 4000
    if (typeof answer !== 'string' || answer.length > limit) return false
    return !question.required || answer.trim().length > 0
  })
}

function validClientPortal(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (typeof value.briefId !== 'string' || !value.briefId.trim() || value.briefId.length > 160 || value.briefId.includes('/')) return false
  if (!value.brief || typeof value.brief !== 'object' || Array.isArray(value.brief) || value.brief.id !== value.briefId) return false
  const briefFields = ['clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline']
  if (!briefFields.every(field => typeof value.brief[field] === 'string' && value.brief[field].length <= 4000)) return false
  if (!Object.entries(clientPortalProgressLimits).every(([field, limit]) => (
    value[field] === undefined || (typeof value[field] === 'string' && value[field].length <= limit)
  ))) return false
  if (!Array.isArray(value.projectStages) || value.projectStages.length > 100) return false
  const stageIds = new Set()
  return value.projectStages.every(stage => {
    if (!stage || typeof stage !== 'object' || Array.isArray(stage)) return false
    if (typeof stage.id !== 'string' || !stage.id.trim() || stage.id.length > 160 || stageIds.has(stage.id)) return false
    stageIds.add(stage.id)
    return typeof stage.name === 'string' && stage.name.length <= 200 &&
      typeof stage.date === 'string' && stage.date.length <= 80 &&
      typeof stage.description === 'string' && stage.description.length <= 2000 &&
      ['pending', 'complete'].includes(stage.status)
  })
}

function getClientPortals(records) {
  if (!records.clientPortals || typeof records.clientPortals !== 'object' || Array.isArray(records.clientPortals)) {
    records.clientPortals = {}
  }
  return records.clientPortals
}

function publicClientPortal(portal) {
  return {
    briefId: portal.briefId,
    brief: publicClientPortalBrief(portal.brief),
    projectStages: publicClientPortalStages(portal.projectStages),
    ...normalizeClientPortalProgress(portal),
    updatedAt: portal.updatedAt,
  }
}

function publicClientPortalBrief(brief = {}) {
  const fields = ['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline']
  return Object.fromEntries(fields.map(field => [field, typeof brief[field] === 'string' ? brief[field] : '']))
}

function publicClientPortalStages(stages = []) {
  if (!Array.isArray(stages)) return []
  return stages.map(stage => ({
    id: typeof stage?.id === 'string' ? stage.id : '',
    name: typeof stage?.name === 'string' ? stage.name : '',
    date: typeof stage?.date === 'string' ? stage.date : '',
    description: typeof stage?.description === 'string' ? stage.description : '',
    status: ['pending', 'complete'].includes(stage?.status) ? stage.status : 'pending',
  }))
}

function normalizeClientPortalProgress(portal = {}) {
  return {
    currentStage: typeof portal.currentStage === 'string' ? portal.currentStage : '',
    progressDescription: typeof portal.progressDescription === 'string' ? portal.progressDescription : '',
    nextStep: typeof portal.nextStep === 'string' ? portal.nextStep : '',
  }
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

  if (request.method === 'POST' && request.url === '/api/proof-galleries') {
    try {
      const input = await readBody(request, maxDeliveryBodyLength)
      if (!validProofGalleryInput(input)) {
        send(response, 400, { error: '校稿画廊内容无效' })
        return
      }
      const records = readRecords()
      const galleries = getProofGalleries(records)
      const gallery = {
        token: randomBytes(32).toString('hex'),
        editorKey: randomBytes(32).toString('hex'),
        projectId: input.projectId.trim(),
        title: input.title.trim() || '作品校稿',
        files: input.files,
        feedback: [],
        createdAt: new Date().toISOString(),
      }
      galleries[gallery.token] = gallery
      writeRecords(records)
      send(response, 201, { gallery: publicProofGallery(gallery), editorKey: gallery.editorKey })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  const proofGalleryRoute = request.url.match(/^\/api\/proof-galleries\/([^/?]+)(?:\/(feedback))?$/)
  if (proofGalleryRoute && (
    request.method === 'GET' && (!proofGalleryRoute[2] || proofGalleryRoute[2] === 'feedback') ||
    request.method === 'PUT' && !proofGalleryRoute[2] ||
    request.method === 'POST' && proofGalleryRoute[2] === 'feedback'
  )) {
    let token
    try {
      token = decodeURIComponent(proofGalleryRoute[1])
    } catch {
      send(response, 404, { error: '找不到这份校稿画廊' })
      return
    }
    if (!validProofGalleryToken(token)) {
      send(response, 404, { error: '找不到这份校稿画廊' })
      return
    }

    const records = readRecords()
    const galleries = getProofGalleries(records)
    const gallery = galleries[token]
    if (!gallery) {
      send(response, 404, { error: '找不到这份校稿画廊' })
      return
    }

    if (request.method === 'GET') {
      if (proofGalleryRoute[2] === 'feedback') {
        send(response, 200, { feedback: gallery.feedback || [] })
        return
      }
      send(response, 200, { gallery: publicProofGallery(gallery) })
      return
    }

    if (request.method === 'PUT') {
      if (request.headers['x-proof-gallery-editor-key'] !== gallery.editorKey) {
        send(response, 403, { error: '只有校稿画廊创建者可以更新内容' })
        return
      }
      try {
        const input = await readBody(request, maxDeliveryBodyLength)
        if (!validProofGalleryInput(input)) {
          send(response, 400, { error: '校稿画廊内容无效' })
          return
        }
        const latestRecords = readRecords()
        const latestGalleries = getProofGalleries(latestRecords)
        const latestGallery = latestGalleries[token]
        if (!latestGallery) {
          send(response, 404, { error: '找不到这份校稿画廊' })
          return
        }
        if (request.headers['x-proof-gallery-editor-key'] !== latestGallery.editorKey) {
          send(response, 403, { error: '只有校稿画廊创建者可以更新内容' })
          return
        }
        const fileIds = new Set(input.files.map(file => file.id))
        const updated = {
          ...latestGallery,
          projectId: input.projectId.trim(),
          title: input.title.trim() || '作品校稿',
          files: input.files,
          feedback: (latestGallery.feedback || []).filter(entry => fileIds.has(entry.artworkId)),
        }
        latestGalleries[token] = updated
        writeRecords(latestRecords)
        send(response, 200, { gallery: publicProofGallery(updated) })
      } catch (error) {
        send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
      }
      return
    }

    try {
      const input = await readBody(request, maxBodyLength)
      if (!validProofGalleryFeedback(input)) {
        send(response, 400, { error: '校稿反馈内容无效' })
        return
      }
      const latestRecords = readRecords()
      const latestGalleries = getProofGalleries(latestRecords)
      const latestGallery = latestGalleries[token]
      if (!latestGallery) {
        send(response, 404, { error: '找不到这份校稿画廊' })
        return
      }
      if (!latestGallery.files.some(file => file.id === input.artworkId)) {
        send(response, 400, { error: '这件作品不属于当前校稿画廊' })
        return
      }
      const previousFeedback = (latestGallery.feedback || []).filter(entry => entry.artworkId !== input.artworkId)
      const feedback = input.status === 'none'
        ? previousFeedback
        : [...previousFeedback, { artworkId: input.artworkId, status: input.status, submittedAt: new Date().toISOString() }]
      const updated = { ...latestGallery, feedback }
      latestGalleries[token] = updated
      writeRecords(latestRecords)
      send(response, 200, { gallery: publicProofGallery(updated) })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  if (request.method === 'POST' && request.url === '/api/client-portals') {
    try {
      const input = await readBody(request)
      if (!validClientPortal(input)) {
        send(response, 400, { error: '委托阶段内容无效' })
        return
      }
      const editorKey = request.headers['x-client-portal-editor-key']
      if (!validDeliveryToken(editorKey)) {
        send(response, 400, { error: '委托编辑密钥无效' })
        return
      }
      const records = readRecords()
      const clientPortals = getClientPortals(records)
      if (clientPortals[input.briefId]) {
        if (clientPortals[input.briefId].editorKey !== editorKey) {
          send(response, 409, { error: '委托共享记录已存在' })
          return
        }
        send(response, 200, { portal: publicClientPortal(clientPortals[input.briefId]) })
        return
      }
      const portal = {
        briefId: input.briefId.trim(),
        brief: Object.fromEntries(['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline'].map(field => [field, input.brief[field]])),
        projectStages: input.projectStages.map(stage => ({
          id: stage.id,
          name: stage.name,
          date: stage.date,
          description: stage.description,
          status: stage.status,
        })),
        ...normalizeClientPortalProgress(input),
        editorKey,
        updatedAt: new Date().toISOString(),
      }
      clientPortals[portal.briefId] = portal
      writeRecords(records)
      send(response, 201, { portal: publicClientPortal(portal) })
    } catch (error) {
      sendClientPortalError(response, error)
    }
    return
  }

  const clientPortalRoute = request.url.match(/^\/api\/client-portals\/([^/?]+)$/)
  if (clientPortalRoute && (request.method === 'GET' || request.method === 'PUT')) {
    let briefId
    try {
      briefId = decodeURIComponent(clientPortalRoute[1])
    } catch {
      send(response, 404, { error: '找不到这份委托' })
      return
    }
    if (!briefId.trim() || briefId.length > 160 || briefId.includes('/')) {
      send(response, 404, { error: '找不到这份委托' })
      return
    }

    let portal
    try {
      portal = getClientPortals(readRecords())[briefId]
    } catch (error) {
      sendClientPortalError(response, error)
      return
    }
    if (!portal) {
      send(response, 404, { error: '找不到这份委托' })
      return
    }
    if (request.method === 'GET') {
      send(response, 200, { portal: publicClientPortal(portal) })
      return
    }
    if (request.headers['x-client-portal-editor-key'] !== portal.editorKey) {
      send(response, 403, { error: '只有委托创建者可以更新阶段' })
      return
    }

    try {
      const input = await readBody(request)
      if (!validClientPortal(input) || input.briefId !== briefId) {
        send(response, 400, { error: '委托阶段内容无效' })
        return
      }
      const latestRecords = readRecords()
      const latestPortals = getClientPortals(latestRecords)
      const latestPortal = latestPortals[briefId]
      if (!latestPortal) {
        send(response, 404, { error: '找不到这份委托' })
        return
      }
      if (request.headers['x-client-portal-editor-key'] !== latestPortal.editorKey) {
        send(response, 403, { error: '只有委托创建者可以更新阶段' })
        return
      }
      const updated = {
        ...latestPortal,
        brief: Object.fromEntries(['id', 'clientName', 'idea', 'artworkType', 'size', 'usage', 'deadline'].map(field => [field, input.brief[field]])),
        projectStages: input.projectStages.map(stage => ({
          id: stage.id,
          name: stage.name,
          date: stage.date,
          description: stage.description,
          status: stage.status,
        })),
        ...normalizeClientPortalProgress({ ...latestPortal, ...input }),
        updatedAt: new Date().toISOString(),
      }
      latestPortals[briefId] = updated
      writeRecords(latestRecords)
      send(response, 200, { portal: publicClientPortal(updated) })
    } catch (error) {
      sendClientPortalError(response, error)
    }
    return
  }

  if (request.method === 'POST' && request.url === '/api/intakes') {
    try {
      const input = await readBody(request)
      if (!validIntake(input)) {
        send(response, 400, { error: '需求表内容无效' })
        return
      }
      const records = readRecords()
      if (!records.intakes || typeof records.intakes !== 'object' || Array.isArray(records.intakes)) records.intakes = {}
      const token = randomBytes(32).toString('hex')
      const editorKey = randomBytes(32).toString('hex')
      const intake = {
        token,
        editorKey,
        briefId: input.briefId.trim(),
        clientName: input.clientName.trim(),
        artworkType: input.artworkType.trim(),
        questions: input.questions.map(question => ({
          id: question.id,
          label: question.label.trim(),
          type: question.type || 'textarea',
          required: question.required === true,
        })),
        answers: {},
        notes: '',
        submittedAt: '',
        createdAt: new Date().toISOString(),
      }
      records.intakes[token] = intake
      writeRecords(records)
      send(response, 201, { token, editorKey })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
    return
  }

  const intakeRoute = request.url.match(/^\/api\/intakes\/([^/?]+)(?:\/(answers|owner))?$/)
  if (intakeRoute && ((request.method === 'GET' && (!intakeRoute[2] || intakeRoute[2] === 'owner')) ||
    (request.method === 'POST' && intakeRoute[2] === 'answers') ||
    (request.method === 'PUT' && intakeRoute[2] === 'owner'))) {
    let token
    try {
      token = decodeURIComponent(intakeRoute[1])
    } catch {
      send(response, 404, { error: '找不到这份需求表' })
      return
    }
    if (!/^[a-f0-9]{64}$/.test(token)) {
      send(response, 404, { error: '找不到这份需求表' })
      return
    }

    const records = readRecords()
    const intake = records.intakes?.[token]
    if (!intake) {
      send(response, 404, { error: '找不到这份需求表' })
      return
    }

    if ((request.method === 'GET' || request.method === 'PUT') && intakeRoute[2] === 'owner' && request.headers['x-intake-editor-key'] !== intake.editorKey) {
      send(response, 403, { error: '只有需求表创建者可以查看提交内容' })
      return
    }

    if (request.method === 'GET') {
      send(response, 200, intakeRoute[2] === 'owner' ? ownerIntake(intake) : publicIntake(intake))
      return
    }

    if (request.method === 'PUT') {
      try {
        const input = await readBody(request)
        if (!input || typeof input.notes !== 'string' || input.notes.length > 4000) {
          send(response, 400, { error: '内部备注无效，最多可填写 4000 个字符' })
          return
        }
        const latestRecords = readRecords()
        const latestIntake = latestRecords.intakes?.[token]
        if (!latestIntake) {
          send(response, 404, { error: '找不到这份需求表' })
          return
        }
        if (request.headers['x-intake-editor-key'] !== latestIntake.editorKey) {
          send(response, 403, { error: '只有需求表创建者可以更新内部备注' })
          return
        }
        const updated = { ...latestIntake, notes: input.notes }
        latestRecords.intakes[token] = updated
        writeRecords(latestRecords)
        send(response, 200, ownerIntake(updated))
      } catch (error) {
        send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
      }
      return
    }

    if (intake.submittedAt) {
      send(response, 409, { error: '这份需求表已经提交' })
      return
    }
    try {
      const input = await readBody(request, maxIntakeAnswersBodyLength)
      if (!validIntakeAnswers(input?.answers, intake.questions)) {
        send(response, 400, { error: '需求表回答无效，请检查必填项和内容长度' })
        return
      }
      const latestRecords = readRecords()
      const latestIntakes = latestRecords.intakes
      const latestIntake = latestIntakes?.[token]
      if (!latestIntake) {
        send(response, 404, { error: '找不到这份需求表' })
        return
      }
      if (latestIntake.submittedAt) {
        send(response, 409, { error: '这份需求表已经提交' })
        return
      }
      const answers = Object.fromEntries(latestIntake.questions.map(question => [question.id, input.answers[question.id] ?? '']))
      const submittedAt = new Date().toISOString()
      latestIntakes[token] = { ...latestIntake, answers, submittedAt }
      writeRecords(latestRecords)
      send(response, 200, { status: 'submitted', submittedAt })
    } catch (error) {
      send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
    }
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
        gallery: cleanDeliveryGallery({
          ...input,
          projectId: input.projectId.trim(),
          title: input.title.trim() || '作品交付',
          published: true,
          updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : new Date().toISOString(),
        }),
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
          gallery: cleanDeliveryGallery({
            ...input,
            projectId: input.projectId.trim(),
            title: input.title.trim() || '作品交付',
            published: true,
            updatedAt: new Date().toISOString(),
          }),
        }
        latestDeliveries[token] = updated
        writeRecords(latestRecords)
        send(response, 200, { delivery: publicDelivery(updated) })
      } catch (error) {
        send(response, error.message === '请求内容过大' ? 413 : 400, { error: error.message })
      }
      return
    }

    if (delivery.gallery.readOnly === true) {
      send(response, 403, { error: '这份交付画廊仅供浏览和下载' })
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
      if (latestDelivery.gallery.readOnly === true) {
        send(response, 403, { error: '这份交付画廊仅供浏览和下载' })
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
