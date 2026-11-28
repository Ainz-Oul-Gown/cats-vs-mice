// shaders/texture_uv.frag
precision mediump float;

// --- Переменные из вершинного шейдера ---
varying highp vec2 vTextureCoord; // Стандартные UV (0..1)

// --- Uniforms ---
uniform sampler2D uSampler;      // Текстура спрайт-листа
uniform highp vec2 uUvOffset;    // Смещение UV для нужного кадра
uniform highp vec2 uUvScale;     // Масштаб UV для нужного кадра
uniform bool uApplyTint;         // Флаг, применять ли оттенок
uniform vec4 uTintColor;         // Цвет и альфа оттенка (например, [0.4, 0.7, 1.0, 0.4])

void main(void) {
  // --- 1. Рассчитываем правильные UV для сэмплирования кадра ---
  highp vec2 sampleCoord = vTextureCoord * uUvScale + uUvOffset;

  // --- 2. Сэмплируем цвет из текстуры ---
  vec4 textureColor = texture2D(uSampler, sampleCoord);

  // --- 3. Отбрасываем прозрачные пиксели ---
  if (textureColor.a < 0.1) {
     discard;
  }

  // --- 4. Применяем оттенок, если нужно ---
  vec4 finalColor = textureColor; // Начинаем с оригинального цвета
  if (uApplyTint) {
    // Смешиваем цвет текстуры с цветом оттенка, используя альфу оттенка
    finalColor.rgb = mix(textureColor.rgb, uTintColor.rgb, uTintColor.a);
    // Альтернативы смешивания (можно раскомментировать и попробовать):
    // Аддитивное: finalColor.rgb = clamp(textureColor.rgb + uTintColor.rgb * uTintColor.a, 0.0, 1.0);
    // Мультипликативное: finalColor.rgb *= mix(vec3(1.0), uTintColor.rgb, uTintColor.a);
  }

  // --- 5. Выводим финальный цвет ---
  // Альфа-канал берем из оригинальной текстуры, чтобы сохранить ее прозрачность
  gl_FragColor = vec4(finalColor.rgb, textureColor.a);
}