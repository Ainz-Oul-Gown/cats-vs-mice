// shaders/blit.vert
// Простой вершинный шейдер для отрисовки полноэкранного квадрата (FSQ)

// Атрибуты вершин квадрата
attribute vec4 aVertexPosition; // Координаты вершин (ожидаются от -0.5 до 0.5)
attribute vec2 aTextureCoord;   // Текстурные координаты (0..1)

// Переменная для передачи текстурных координат во фрагментный шейдер
varying highp vec2 vTextureCoord;

void main(void) {
  // Преобразуем координаты вершин из [-0.5, 0.5] в клип-пространство [-1, 1]
  // Это делается умножением на 2.
  // Если твои QUAD_VERTICES уже от -1 до 1, то просто напиши: gl_Position = aVertexPosition;
  gl_Position = vec4(aVertexPosition.x * 2.0, aVertexPosition.y * 2.0, 0.0, 1.0);

  // Просто передаем текстурные координаты без изменений
  vTextureCoord = aTextureCoord;
}