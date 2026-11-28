// shaders/texture.vert (НОВЫЙ ФАЙЛ)
attribute vec4 aVertexPosition;
attribute vec2 aTextureCoord; // Атрибут для UV

uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;

varying highp vec2 vTextureCoord; // Varying для передачи UV во фрагментный

void main(void) {
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
  vTextureCoord = aTextureCoord; // Передаем UV
}