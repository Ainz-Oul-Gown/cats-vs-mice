// shaders/circle.frag
precision mediump float;

varying highp vec2 vTextureCoord; // Получаем UV от вершинного (0.0-1.0)

uniform vec4 uBaseColor; // Базовый цвет и альфа, передаваемые из JS (например, красный или золотой)

// --- Параметры ---
const float radius = 0.5;          // Внешний радиус круга
const float lineThickness = 0.008; // Толщина линии обводки (чуть толще для заметности)
const float fillOpacity = 0.15;    // НЕпрозрачность светлой заливки (15%)
const float ringDarkenFactor = 0.6; // Насколько темнее/контрастнее будет кольцо (0.0 = черный, 1.0 = тот же цвет)
const float smoothness = 0.001;    // Сглаживание краев

void main() {
    // Координаты от центра текстуры (0.5, 0.5)
    vec2 fromCenter = vTextureCoord - vec2(0.5);
    float dist = length(fromCenter); // Расстояние от центра

    // --- 1. Определяем базовый цвет и альфу заливки ---
    // Используем RGB из uBaseColor, но с низкой прозрачностью fillOpacity
    vec3 fillColor = uBaseColor.rgb;
    float fillAlphaFactor = 1.0 - smoothstep(radius - smoothness, radius + smoothness, dist);
    float baseAlpha = fillAlphaFactor * fillOpacity * uBaseColor.a; // Альфа для заливки

    // --- 2. Определяем цвет кольца ---
    // Делаем его темнее или контрастнее базового цвета
    vec3 ringColor = uBaseColor.rgb * ringDarkenFactor;
    // Альфа кольца будет максимальной (равна uBaseColor.a), но только там, где оно есть
    float innerEdge = radius - lineThickness * 0.5;
    float outerEdge = radius + lineThickness * 0.5;
    float riseAlpha = smoothstep(innerEdge - smoothness, innerEdge + smoothness, dist);
    float fallAlpha = 1.0 - smoothstep(outerEdge - smoothness, outerEdge + smoothness, dist);
    float ringAlphaFactor = riseAlpha * fallAlpha; // Коэффициент формы кольца (0.0 до 1.0)
    float ringAlpha = ringAlphaFactor * uBaseColor.a; // Альфа самого кольца

    // --- 3. Смешиваем цвета заливки и кольца ---
    // Используем ringAlphaFactor как фактор смешивания:
    // - Если ringAlphaFactor = 1 (внутри кольца), цвет будет ringColor.
    // - Если ringAlphaFactor = 0 (вне кольца), цвет будет fillColor.
    vec3 finalColor = mix(fillColor, ringColor, ringAlphaFactor);

    // --- 4. Комбинируем альфы ---
    // Берем максимум из альфы заливки и альфы кольца, чтобы кольцо перекрывало
    float combinedAlpha = max(baseAlpha, ringAlpha);

    // Отбрасываем полностью прозрачные пиксели
    if (combinedAlpha < 0.001) {
        discard;
    }

    // Выводим цвет с преумноженной альфой
    gl_FragColor = vec4(finalColor * combinedAlpha, combinedAlpha);
    // Альтернатива без преумножения (если блендинг настроен иначе):
    // gl_FragColor = vec4(finalColor, combinedAlpha);
}