// shaders/blit.frag
// Простой фрагментный шейдер для копирования текстуры

// Устанавливаем точность для float (обычно mediump достаточно)
precision mediump float;

// Текстурные координаты, полученные из вершинного шейдера
varying highp vec2 vTextureCoord;

// Uniform для текстуры, которую нужно нарисовать
uniform sampler2D uSampler;

void main(void) {
  // Просто сэмплируем цвет из текстуры по переданным координатам
  // и выводим его как финальный цвет фрагмента.
  gl_FragColor = texture2D(uSampler, vTextureCoord);
}