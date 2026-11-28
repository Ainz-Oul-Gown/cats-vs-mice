// shaders/basic.frag
precision mediump float; // Или highp

// varying highp vec2 vTextureCoord; // <-- УДАЛИ/ЗАКОММЕНТИРУЙ

uniform vec4 uColor;

void main(void) {
  gl_FragColor = uColor; // Используем только uniform цвет
}