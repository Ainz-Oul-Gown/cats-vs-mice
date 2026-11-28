// shaders/circle.frag
precision mediump float;

varying highp vec2 vTextureCoord; // Получаем UV от вершинного (0.0-1.0)

uniform vec4 uColor; // Цвет ОБВОДКИ (включая альфу для прозрачности)

// --- Параметры для обводки ---
const float radius = 0.5;         // Радиус, где должна быть линия (центр в 0.5, 0.5)
const float lineThickness = 0.006; // Толщина линии обводки (в долях UV)
const float smoothness = 0.001;   // Сглаживание краев самой линии (меньше толщины)

void main() {
    // Координаты от центра текстуры (0.5, 0.5)
    vec2 fromCenter = vTextureCoord - vec2(0.5);
    float dist = length(fromCenter); // Расстояние от центра

    // --- Расчет альфы для линии обводки ---
    // Мы хотим, чтобы альфа была 1.0 в полосе [radius - thickness/2, radius + thickness/2]
    // и 0.0 везде вне этой полосы, с плавными краями.

    // 1. Плавный подъем до 1.0 на ВНУТРЕННЕМ краю линии
    float innerEdge = radius - lineThickness * 0.5;
    float riseAlpha = smoothstep(innerEdge - smoothness, innerEdge + smoothness, dist);

    // 2. Плавный спад от 1.0 до 0.0 на ВНЕШНЕМ краю линии
    float outerEdge = radius + lineThickness * 0.5;
    // (1.0 - smoothstep) дает спад: 1 при dist < outerEdge, 0 при dist > outerEdge
    float fallAlpha = 1.0 - smoothstep(outerEdge - smoothness, outerEdge + smoothness, dist);

    // 3. Умножаем подъем и спад, чтобы получить "пик" альфы = 1.0 только внутри линии
    float lineAlpha = riseAlpha * fallAlpha;

    // Если пиксель полностью прозрачный, отбрасываем его
    if (lineAlpha < 0.001) {
        discard;
    }

    // Умножаем альфу цвета, переданного из JS, на альфу формы линии
    float finalAlpha = uColor.a * lineAlpha;

    // Выводим цвет с преумноженной альфой (для стандартного блендинга)
    gl_FragColor = vec4(uColor.rgb * finalAlpha, finalAlpha);
}