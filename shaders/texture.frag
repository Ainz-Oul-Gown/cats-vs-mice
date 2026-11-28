// texture.frag (для простого вывода текстуры)
precision mediump float;

varying highp vec2 vTextureCoord; // Получаем из basic.vert
uniform sampler2D uSampler;      // Текстура (например, из FBO)

void main(void) {
  gl_FragColor = texture2D(uSampler, vTextureCoord);
}