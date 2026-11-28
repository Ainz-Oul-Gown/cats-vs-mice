// shaders/ripple.vert
// --- VERTEX SHADER ---
// (Добавлен/Исправлен для передачи vTextureCoord)
attribute vec4 aVertexPosition;
attribute vec2 aTextureCoord; // Принимает UV
uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;

varying highp vec2 vTextureCoord; // Объявлен для передачи

void main(void) {
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
  vTextureCoord = aTextureCoord; // Передаем UV во фрагментный шейдер
}