// Файл: shaders/bubble.frag
precision highp float;

// Varying: Интерполированные текстурные координаты из вершинного шейдера (0.0-1.0).
// Квадрат, на который натягивается этот шейдер, имеет координаты от (0,0) до (1,1).
varying highp vec2 vTextureCoord;

// Uniform: Базовый цвет внутренней части пузырька (RGBA), передаваемый из JavaScript.
// Предполагается, что этот цвет НЕ преумножен на альфу в JS.
uniform vec4 uColor;

// --- Параметры для настройки внешнего вида пузырька ---

// Радиус основной части круга в текстурных координатах (0.0 до 0.5 от центра)
// Центр текстурных координат находится в (0.5, 0.5)
const float radius = 0.5;

// Границы обводки (расстояния от центра)
const float outlineInnerEdge = 0.47; // Где начинается обводка (чуть внутри радиуса)
const float outlineOuterEdge = 0.5;  // Где кончается обводка (на границе радиуса)

// Ширина для сглаживания краев круга и обводки (предотвращает "лесенки").
// Уменьшение значения сделает края более резкими, увеличение - более размытыми.
const float smoothWidth = 0.015;

// Цвет обводки (RGBA). Альфа здесь влияет на смешивание обводки с основным цветом uColor.
// Если нужна четкая непрозрачная обводка, установите альфу в 1.0.
const vec4 outlineColor = vec4(2.4, 2.4, 2.8, 0.3); // Светлый серо-голубой, полупрозрачный


void main() {
    // 1. Вычисляем расстояние от центра текстурных координат (0.5, 0.5)
    vec2 coordFromCenter = vTextureCoord - vec2(0.5);
    float distFromCenter = length(coordFromCenter);

    // 2. Вычисляем общую альфу (прозрачность) для всего круга с плавным краем
    // Используем smoothstep для плавного перехода от 1.0 (внутри) к 0.0 (снаружи)
    // на границе радиуса (с учетом ширины сглаживания).
    // bubbleAlpha будет 1.0 в центре и плавно уменьшаться к 0.0 на краю радиуса.
    float bubbleAlpha = 1.0 - smoothstep(radius - smoothWidth, radius + smoothWidth, distFromCenter);

    // 3. Оптимизация: Если пиксель точно за пределами круга (с учетом сглаживания),
    // отбрасываем его, чтобы не тратить ресурсы и избежать артефактов смешивания.
    // Используем небольшой порог (чуть больше нуля) для надежности.
    if (bubbleAlpha < 0.01) {
        discard; // Прекратить обработку этого фрагмента
    }

    // 4. Вычисляем фактор обводки (outlineFactor)
    // Это значение будет плавно изменяться от 0.0 до 1.0 и обратно до 0.0
    // в узкой полосе между outlineInnerEdge и outlineOuterEdge.
    // smoothstep(a, b, x) дает 0 при x<a, 1 при x>b, плавно между.
    // Первый smoothstep поднимается до 1 на innerEdge.
    // Второй smoothstep поднимается до 1 на outerEdge, (1.0 - второй) опускается до 0 на outerEdge.
    // Умножение дает пик = 1.0 между краями обводки.
    float outlineFactor = smoothstep(outlineInnerEdge - smoothWidth, outlineInnerEdge + smoothWidth, distFromCenter) *
                         (1.0 - smoothstep(outlineOuterEdge - smoothWidth, outlineOuterEdge + smoothWidth, distFromCenter));

    // 5. Смешиваем базовый цвет (uColor) и цвет обводки (outlineColor)
    // Функция mix(x, y, a) интерполирует между x и y на основе a: x*(1-a) + y*a.
    // Когда outlineFactor = 0 (центр), цвет будет uColor.
    // Когда outlineFactor = 1 (на линии обводки), цвет будет outlineColor.
    vec4 mixedColor = mix(uColor, outlineColor, outlineFactor);

    // 6. Преумножение на альфу (Premultiply Alpha)
    // Это необходимо для корректной работы с функцией смешивания gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA) в JS.
    // Вычисляем финальную альфу, учитывая и прозрачность смешанного цвета (обводки или тела),
    // и общую прозрачность всего круга (которая падает к краям).
    float finalAlpha = mixedColor.a * bubbleAlpha;

    // Умножаем RGB компоненты смешанного цвета на финальную альфу.
    vec3 finalRgb = mixedColor.rgb * finalAlpha;

    // 7. Выводим финальный цвет
    // Вектор gl_FragColor содержит (R*A, G*A, B*A, A), где A - это finalAlpha.
    gl_FragColor = vec4(finalRgb, finalAlpha);
}