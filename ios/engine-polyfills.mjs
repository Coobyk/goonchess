if (!globalThis.performance) {
  globalThis.performance = { now: () => Date.now() }
}

if (!globalThis.TextEncoder) {
  globalThis.TextEncoder = class TextEncoder {
    encode(input = '') {
      const bytes = []
      for (const char of String(input)) {
        let code = char.codePointAt(0)
        if (code < 0x80) bytes.push(code)
        else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
        else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
        else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
      }
      return Uint8Array.from(bytes)
    }
  }
}

if (!globalThis.TextDecoder) {
  globalThis.TextDecoder = class TextDecoder {
    decode(input = new Uint8Array()) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
      const points = []
      for (let i = 0; i < bytes.length; i++) {
        const first = bytes[i]
        if (first < 0x80) points.push(first)
        else if (first < 0xe0) points.push(((first & 0x1f) << 6) | (bytes[++i] & 0x3f))
        else if (first < 0xf0) points.push(((first & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f))
        else points.push(((first & 0x07) << 18) | ((bytes[++i] & 0x3f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f))
      }
      return String.fromCodePoint(...points)
    }
  }
}

if (!globalThis.btoa) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  globalThis.btoa = (binary) => {
    let output = ''
    for (let i = 0; i < binary.length; i += 3) {
      const a = binary.charCodeAt(i)
      const b = i + 1 < binary.length ? binary.charCodeAt(i + 1) : NaN
      const c = i + 2 < binary.length ? binary.charCodeAt(i + 2) : NaN
      output += alphabet[a >> 2] + alphabet[((a & 3) << 4) | ((b || 0) >> 4)]
      output += Number.isNaN(b) ? '=' : alphabet[((b & 15) << 2) | ((c || 0) >> 6)]
      output += Number.isNaN(c) ? '=' : alphabet[c & 63]
    }
    return output
  }
  globalThis.atob = (encoded) => {
    const clean = String(encoded).replace(/=+$/, '')
    let output = ''
    for (let i = 0; i < clean.length; i += 4) {
      const chunk = [0, 1, 2, 3].map((offset) => alphabet.indexOf(clean[i + offset] ?? 'A'))
      const bits = (chunk[0] << 18) | (chunk[1] << 12) | (chunk[2] << 6) | chunk[3]
      output += String.fromCharCode((bits >> 16) & 255)
      if (i + 2 < clean.length) output += String.fromCharCode((bits >> 8) & 255)
      if (i + 3 < clean.length) output += String.fromCharCode(bits & 255)
    }
    return output
  }
}

