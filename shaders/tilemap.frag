// shaders/tilemap.frag
// Фрагментный шейдер для отрисовки тайлов из атласа

precision mediump float; // Точность для float

varying highp vec2 vTextureCoord; // Получаем интерполированные UV из вершинного шейдера

uniform sampler2D uSampler;       // Сэмплер для текстурного атласа (тайлсета)

void main(void) {
  // Просто берем цвет пикселя из текстуры по переданным UV координатам
  vec4 texColor = texture2D(uSampler, vTextureCoord);

  // Проверка на полностью прозрачные пиксели (необязательно, но может помочь)
  // if (texColor.a < 0.1) {
  //   discard; // Не рисуем полностью прозрачные пиксели
  // }

  gl_FragColor = texColor; // Выводим цвет
}