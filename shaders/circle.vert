// shaders/circle.vert
attribute vec4 aVertexPosition;
attribute vec2 aTextureCoord; // Хотя не используем для сэмплирования, передаем для frag

uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;

varying highp vec2 vTextureCoord; // Передаем UV во фрагментный шейдер

void main(void) {
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
  vTextureCoord = aTextureCoord; // Просто передаем дальше
}