// 二进制格式 RTB2 | 24 字节 nonce | 16 字节认证标签 | 密文。
// 只接受这一种封装，不以明文重试。内层仍由 backup.decode 校验题库和记录。
const box = require('./vendor/secretbox')
const key = new Uint8Array(require('./backup-key.local.js'))
const magic = [0x52, 0x54, 0x42, 0x32]
const offset = magic.length + box.nonceLength
const overhead = offset + box.overheadLength
const MAX_BYTES = require('./backup').MAX_BYTES + overhead

function randomNonce() {
  return new Promise((resolve, reject) => {
    wx.getRandomValues({
      length: box.nonceLength,
      success(res) {
        if (!res || !res.randomValues || res.randomValues.byteLength !== box.nonceLength) {
          reject(new Error('无法生成随机数'))
          return
        }
        resolve(new Uint8Array(res.randomValues))
      },
      fail: reject
    })
  })
}

// 进度白名单只有 ASCII 题号、时间、数字和固定字段，拒绝静默截断新字段。
async function seal(text) {
  if (!text.length || text.length + overhead > MAX_BYTES || /[^\x00-\x7f]/.test(text)) {
    throw new Error('备份数据无效')
  }
  const nonce = await randomNonce()
  const plain = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) plain[i] = text.charCodeAt(i)
  const output = new Uint8Array(overhead + plain.length)
  output.set(magic)
  output.set(nonce, magic.length)
  output.set(box(plain, nonce, key), offset)
  return output.buffer
}

// 开发者工具的 readFileSync 可能返回跨域 ArrayBuffer（instanceof 为 false）或 Uint8Array 视图。
// 统一按字节来源转换，再做格式校验。
function view(buffer) {
  if (buffer instanceof ArrayBuffer ||
      Object.prototype.toString.call(buffer) === '[object ArrayBuffer]') {
    return new Uint8Array(buffer)
  }
  if (ArrayBuffer.isView(buffer)) {
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  }
  throw new Error('备份格式无效')
}

function open(buffer) {
  let bytes
  try { bytes = view(buffer) } catch (e) { throw new Error('备份格式无效') }
  if (bytes.byteLength <= overhead || bytes.byteLength > MAX_BYTES) {
    throw new Error('备份格式无效')
  }
  if (!magic.every((v, i) => bytes[i] === v)) throw new Error('请选择新版加密备份')
  const plain = box.open(bytes.subarray(offset), bytes.subarray(magic.length, offset), key)
  if (!plain) throw new Error('备份校验失败')
  const chunks = []
  for (let i = 0; i < plain.length; i += 4096) {
    chunks.push(String.fromCharCode.apply(null, plain.subarray(i, i + 4096)))
  }
  return chunks.join('')
}

module.exports = { seal, open, MAX_BYTES }
