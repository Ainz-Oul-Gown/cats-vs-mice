// shaders/tilemap.vert
// Вершинный шейдер для отрисовки тайлов из атласа

attribute vec4 aVertexPosition;  // Координаты вершины квадрата (-0.5 до 0.5)
attribute vec2 aTextureCoord;    // Базовые UV координаты квадрата (0.0 до 1.0)

uniform mat4 uProjectionMatrix;  // Матрица проекции (ортографическая)
uniform mat4 uModelViewMatrix;   // Матрица трансформации тайла (позиция, масштаб)

// Uniforms для указания нужного тайла в атласе
uniform vec2 uUvOffset;          // Смещение UV (minU, minV) для левого нижнего угла тайла в атласе
uniform vec2 uUvScale;           // Масштаб UV (ширина UV, высота UV) для размера тайла в атласе

varying highp vec2 vTextureCoord; // Передаем финальные UV во фрагментный шейдер

void main(void) {
  // Рассчитываем позицию вершины тайла на экране
  gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;

  // Рассчитываем и передаем UV-координаты для конкретного тайла в атласе:
  // Берем базовые UV квадрата (0..1), масштабируем их до размера тайла в атласе
  // и смещаем на позицию тайла в атласе.
  vTextureCoord = aTextureCoord * uUvScale + uUvOffset;
}