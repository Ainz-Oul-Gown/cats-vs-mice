attribute vec4 aVertexPosition;
attribute vec2 aTextureCoord; // Стандартные UV (0..1 для квадрата)

uniform mat4 uProjectionMatrix;
uniform mat4 uModelViewMatrix;

// --- VVV Передаем UV во фрагментный шейдер VVV ---
varying highp vec2 vTextureCoord;
// --- ^^^ ---

void main(void) {
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
  // --- VVV Просто передаем UV дальше VVV ---
  vTextureCoord = aTextureCoord;
  // --- ^^^ ---
}