// shaders/aura.vert
attribute vec4 aVertexPosition;
attribute vec2 aTextureCoord; // Используем UV для расчета градиента

uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;

varying highp vec2 vTextureCoord; // Передаем UV во фрагментный

void main(void) {
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
  vTextureCoord = aTextureCoord;
}