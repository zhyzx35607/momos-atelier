import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const host = process.env.APPROVALS_API_HOST || '127.0.0.1'
const port = Number(process.env.APPROVALS_API_PORT || 4174)
const dataFile = resolve(process.env.APPROVALS_DATA_FILE || '.data/commission-approvals.json')
const corsOrigin = process.env.APPROVALS_CORS_ORIGIN || '*'
const maxBodyLength = 128 * 1024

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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(value))
}

async function readBody(request) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > maxBodyLength) throw new Error('请求内容过大')
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new Error('请求内容格式无效')
  }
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
