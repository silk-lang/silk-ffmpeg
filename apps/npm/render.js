// Pictures on a canvas. Planes go to the graphics card as they are, and a shader makes colours of them, so nothing converts pixels one by one here.
import { isLikeHd } from './decoders.js'
import { MediaError } from './errors.js'

const VERTEX = `#version 300 es
uniform vec4 turn; uniform vec4 siting; out vec2 at; out vec2 colorAt;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  at = p;
  colorAt = p * siting.xy + siting.zw;
  vec2 q = p * 2.0 - 1.0;
  gl_Position = vec4(turn.x * q.x + turn.z * q.y, -(turn.y * q.x + turn.w * q.y), 0, 1);
}`
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D first, second, third; uniform mat3 toRgb; uniform vec3 offset; uniform int layout_; uniform vec2 bytes;
in vec2 at; in vec2 colorAt; out vec4 color;
float one(sampler2D t, vec2 p) { return dot(texture(t, p).rg, bytes); }
void main() {
  vec3 v;
  if (layout_ == 0) v = vec3(one(first, at), one(second, colorAt), one(third, colorAt));
  else if (layout_ == 1) v = vec3(one(first, at), texture(second, colorAt).rg);
  else if (layout_ == 2) v = vec3(one(first, at), texture(second, colorAt).gr);
  else if (layout_ == 3) v = vec3(one(first, at), 0, 0);
  else if (layout_ == 4) v = vec3(dot(texture(second, colorAt).rg, bytes), dot(texture(second, colorAt).ba, bytes), 0).zxy + vec3(one(first, at), 0, 0);
  else { color = vec4(texture(first, at).rgb, 1); if (layout_ == 6) color = color.bgra; return; }
  color = vec4(clamp(toRgb * (v - offset), 0.0, 1.0), 1);
}`
const PLANAR = 0, NV12 = 1, NV21 = 2, GRAY = 3, P010 = 4, RGB = 5, BGR = 6

/** How a pixel format is stored, for those that a shader reads. */
const layoutOf = (format) => {
  const deep = /(9|10|12|14|16)(le|be)$/.exec(format), bits = deep ? Number(deep[1]) : 8, isBig = deep?.[2] === 'be'
  if (/^yuv[aj]?4\d\dp/.test(format)) return { layout: PLANAR, bits, isBig, isFull: format.startsWith('yuvj') }
  if (/^gbra?p/.test(format)) return { layout: PLANAR, bits, isBig, isRgb: true }
  if (/^gray(\d+[lb]e)?$/.test(format)) return { layout: GRAY, bits, isBig, isFull: true }
  if (/^nv(12|16|24)$/.test(format)) return { layout: NV12, bits: 8 }
  if (/^nv(21|42)$/.test(format)) return { layout: NV21, bits: 8 }
  if (/^p[024]1[026]le$/.test(format)) return { layout: P010, bits: 16 }
  if (/^rgb(a|0|24)$/.test(format)) return { layout: RGB, size: format === 'rgb24' ? 3 : 4 }
  if (/^bgr(a|0|24)$/.test(format)) return { layout: BGR, size: format === 'bgr24' ? 3 : 4 }
  return null
}

/** The parts of red and blue in the brightness, for each `AVColorSpace`. A file that does not say it is old television or HD, by its size. */
const WEIGHTS = { 1: [0.2126, 0.0722], 4: [0.3, 0.11], 5: [0.299, 0.114], 6: [0.299, 0.114], 7: [0.212, 0.087], 9: [0.2627, 0.0593], 10: [0.2627, 0.0593] }
const colorMatrix = (picture, { bits, isFull, isRgb }) => {
  const { range, matrix } = picture.color, isWide = range === 2 || (isFull && range !== 1) || (isRgb && range !== 1)
  // P010 has its ten bits at the top of sixteen, so sixteen is right for it.
  const full = 2 ** bits - 1, unit = 2 ** (bits - 8), low = isWide ? 0 : 16 * unit / full, y = isWide ? 1 : full / (219 * unit), c = isWide ? 1 : full / (224 * unit)
  // By columns. The planes of RGB are green, blue and red.
  if (isRgb) return { offset: [low, low, low], toRgb: [0, y, 0, 0, 0, y, y, 0, 0] }
  const offset = [low, 128 * unit / full, 128 * unit / full]
  // YCgCo
  if (matrix === 8) return { offset, toRgb: [y, y, y, -c, c, -c, c, 0, -c] }
  const [r, b] = WEIGHTS[matrix] ?? WEIGHTS[isLikeHd(picture) ? 1 : 6], g = 1 - r - b, u = 2 * (1 - b) * c, v = 2 * (1 - r) * c
  return { offset, toRgb: [y, y, y, 0, -u * b / g, u, v, -v * r / g, 0] }
}

export class Renderer {
  #canvas; #gl = null; #flat = null; #program; #places = {}; #textures = []; #last = null; #matrix = null

  constructor(canvas) {
    this.#canvas = canvas
    this.#gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' })
    if (this.#gl) {
      this.name = 'WebGL'
      this.#prepare()
      canvas.addEventListener('webglcontextlost', this.#lost)
      canvas.addEventListener('webglcontextrestored', this.#restored)
    } else {
      this.name = '2D canvas'
      this.#flat = canvas.getContext('2d', { alpha: false })
      if (!this.#flat) throw new MediaError('unsupported', 'this canvas gives neither WebGL nor a 2D context')
    }
  }
  #lost = (e) => e.preventDefault()
  #restored = () => { this.#textures = []; this.#prepare(); if (this.#last) this.#paint(this.#last) }

  #prepare() {
    const gl = this.#gl, program = gl.createProgram()
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); gl.deleteShader(s)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new MediaError('internal', gl.getProgramInfoLog(program) || 'the shader does not work')
    gl.useProgram(this.#program = program)
    this.#places = Object.fromEntries(['turn', 'siting', 'toRgb', 'offset', 'layout_', 'bytes'].map((n) => [n, gl.getUniformLocation(program, n)]))
    ;['first', 'second', 'third'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(program, n), i))
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  }

  /** A texture of a size and a kind, kept for the next picture. */
  #texture(i, kind, width, height) {
    const gl = this.#gl, old = this.#textures[i]
    gl.activeTexture(gl.TEXTURE0 + i)
    if (old && old.kind === kind && old.width === width && old.height === height) return
    if (old) gl.deleteTexture(old.texture)
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    if (kind) gl.texStorage2D(gl.TEXTURE_2D, 1, kind, width, height)
    this.#textures[i] = { texture, kind, width, height }
  }
  #plane(i, plane, size) {
    const gl = this.#gl, [kind, format] = [[], [gl.R8, gl.RED], [gl.RG8, gl.RG], [gl.RGB8, gl.RGB], [gl.RGBA8, gl.RGBA]][size], width = plane.rowSize / size
    this.#texture(i, kind, width, plane.rows)
    let { data, stride } = plane
    if (stride % size) {
      // Rows of three bytes for a pixel that do not start at a whole pixel.
      const packed = new Uint8Array(plane.rowSize * plane.rows)
      for (let y = 0; y < plane.rows; y++) packed.set(data.subarray(y * stride, y * stride + plane.rowSize), y * plane.rowSize)
      data = packed; stride = plane.rowSize
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride / size)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, plane.rows, format, gl.UNSIGNED_BYTE, data)
  }

  /** Whether `draw` can show pictures of this format. */
  static canShow(format) { return layoutOf(format) !== null }

  /**
   * Shows a picture and keeps it until the next one, to show it again when the graphics card forgets it. `matrix` says how the container turns it. The
   * canvas gets the size of the picture as it is seen; how large it is on the page is up to the page.
   */
  draw(picture, matrix = [1, 0, 0, 1]) {
    this.#matrix = matrix
    if (this.#last !== picture) this.#last?.close()
    this.#last = picture
    this.#paint(picture)
  }
  #paint(p) {
    const [a, b, c, d] = this.#matrix, w = p.width * p.pixelAspect, h = p.height, canvas = this.#canvas
    const width = Math.max(1, Math.round(Math.abs(a) * w + Math.abs(c) * h)), height = Math.max(1, Math.round(Math.abs(b) * w + Math.abs(d) * h))
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
    if (this.#flat) {
      const frame = p.toVideoFrame(), g = this.#flat
      g.setTransform(a, b, c, d, width / 2, height / 2)
      g.drawImage(frame, -w / 2, -h / 2, w, h)
      return frame.close()
    }
    const gl = this.#gl
    if (gl.isContextLost()) return
    gl.viewport(0, 0, width, height)
    gl.uniform4f(this.#places.turn, a * w / width, b * w / height, c * h / width, d * h / height)
    if (p.frame) {
      this.#texture(0, 0, 0, 0)
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.frame)
      gl.uniform1i(this.#places.layout_, RGB)
      return gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    const l = layoutOf(p.format)
    if (!l) throw new MediaError('unsupported', `pictures of the format ${p.format} cannot be shown`)
    gl.uniform1i(this.#places.layout_, l.layout)
    if (l.size) this.#plane(0, p.planes[0], l.size)
    else {
      const size = l.bits > 8 ? 2 : 1, [first, second] = p.planes
      this.#plane(0, first, size)
      if (l.layout === PLANAR) for (const i of [1, 2]) this.#plane(i, p.planes[i], size)
      else if (l.layout !== GRAY) this.#plane(1, second, 2 * size)
      const low = 255 / (2 ** l.bits - 1)
      gl.uniform2f(this.#places.bytes, ...(size === 1 ? [1, 0] : l.isBig ? [low * 256, low] : [low, low * 256]))
      const { offset, toRgb } = colorMatrix(p, l)
      gl.uniform3fv(this.#places.offset, offset); gl.uniformMatrix3fv(this.#places.toRgb, false, toRgb)
      if (second) {
        // Where the samples of colour are between those of brightness: `AVChromaLocation`, on the left side when a file does not say it.
        const parts = l.layout === PLANAR ? size : 2 * size, cw = second.rowSize / parts, ch = second.rows, rx = cw < p.width ? Math.round(p.width / cw) : 1, ry = ch < p.height ? Math.round(p.height / ch) : 1
        const where = p.color.location || (l.isFull ? 2 : 1), x = where % 2 ? 0.5 - 0.5 / rx : 0, y = where === 3 || where === 4 ? 0.5 - 0.5 / ry : where > 4 ? 0.5 / ry - 0.5 : 0
        gl.uniform4f(this.#places.siting, p.width / rx / cw, p.height / ry / ch, x / cw, y / ch)
      }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  /** Gives the picture and the textures back. The canvas can have another renderer after it. */
  close() {
    this.#last?.close()
    this.#last = null
    this.#canvas.removeEventListener('webglcontextlost', this.#lost)
    this.#canvas.removeEventListener('webglcontextrestored', this.#restored)
    if (this.#gl) { for (const t of this.#textures) this.#gl.deleteTexture(t.texture); this.#gl.deleteProgram(this.#program) }
    this.#textures = []
  }
}
