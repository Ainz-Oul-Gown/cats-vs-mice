// Файл: shaders/ripple.frag
precision mediump float;

varying highp vec2 vTextureCoord;

const int MAX_RIPPLES = 5;

uniform sampler2D uSampler;
uniform vec2 uRippleCenters[MAX_RIPPLES];
uniform float uRippleStartTimes[MAX_RIPPLES];
uniform int uActiveRippleCount;
uniform float uTime;
uniform float uRippleScale;
uniform vec2 uResolution;

const float RIPPLE_FREQUENCY = 18.0;
const float RIPPLE_AMPLITUDE = 0.01;
const float RIPPLE_SPEED = 300.0;
const float RIPPLE_FADE_TIME = 0.8;

// --- VVV НОВЫЙ ПАРАМЕТР VVV ---
// Радиус (в пикселях) от центра, в пределах которого волна плавно нарастает от 0 до полной силы.
// Меньшее значение = более резкое появление волны около центра.
// Большее значение = волна будет слабой на большем расстоянии от центра.
const float CENTER_FADE_RADIUS = 20.0;
// --- ^^^ КОНЕЦ НОВОГО ПАРАМЕТРА ^^^ ---


void main() {
    vec2 totalUvDisplacement = vec2(0.0);
    float maxRippleStrength = 0.0;

    for (int i = 0; i < MAX_RIPPLES; i++) {
        if (i < uActiveRippleCount) {
            vec2 centerScreen = uRippleCenters[i];
            float startTime = uRippleStartTimes[i];
            float timeElapsed = uTime - startTime;

            vec2 adjustedCenterScreen = vec2(centerScreen.x, uResolution.y - centerScreen.y);
            float distScreen = distance(gl_FragCoord.xy, adjustedCenterScreen);

            float scaledSpeed = RIPPLE_SPEED;
            float currentRippleRadiusScreen = timeElapsed * scaledSpeed;

            float rippleEffectStrength = 0.0;

            if (distScreen < currentRippleRadiusScreen && timeElapsed < RIPPLE_FADE_TIME) {
                 // Коэффициент затухания (по времени и к ВНЕШНЕМУ краю) - ОСТАВЛЯЕМ как было
                 float falloff =
                    (1.0 - smoothstep(0.0, RIPPLE_FADE_TIME, timeElapsed)) // Затухание по времени
                    * smoothstep(currentRippleRadiusScreen, currentRippleRadiusScreen * 0.5, distScreen); // Затухание к ВНЕШНЕМУ краю

                 // --- VVV Рассчитываем фактор затухания к ЦЕНТРУ VVV ---
                 // smoothstep(0.0, R, x) дает: 0 при x=0, 1 при x=R, плавно между
                 float centerFadeFactor = smoothstep(0.0, CENTER_FADE_RADIUS, distScreen);
                 // --- ^^^ КОНЕЦ РАСЧЕТА ФАКТОРА ^^^ ---

                 // Сила волны (синусоида) - базовая
                 float baseWaveStrength = sin(distScreen / (8.0 * uRippleScale + RIPPLE_FREQUENCY * 0.4) - timeElapsed * RIPPLE_FREQUENCY * 0.25);

                 // --- VVV МОДИФИЦИРУЕМ СИЛУ: Умножаем на оба фактора затухания VVV ---
                 rippleEffectStrength = baseWaveStrength * falloff * centerFadeFactor; // Умножаем на centerFadeFactor
                 // --- ^^^ КОНЕЦ МОДИФИКАЦИИ ^^^ ---

                 // Обновляем максимальную силу (используем abs, т.к. sin может быть < 0)
                 maxRippleStrength = max(maxRippleStrength, abs(rippleEffectStrength));
            }

            // --- Расчет смещения UV (остается как было, использует rippleEffectStrength) ---
            vec2 directionScreen = gl_FragCoord.xy - adjustedCenterScreen;
            float dirLengthScreen = length(directionScreen);

            if (dirLengthScreen > 0.001) {
                directionScreen = directionScreen / dirLengthScreen;
                float amplitudePx = RIPPLE_AMPLITUDE * uResolution.y * 1.5;
                vec2 displacementPx = directionScreen * rippleEffectStrength * amplitudePx; // <-- Сила уже учитывает затухание к центру
                vec2 displacementUv = displacementPx / uResolution;
                totalUvDisplacement += displacementUv;
            }
            // --- Конец расчета смещения UV ---

        } // Конец if
    } // Конец for

    // --- Применяем суммарное смещение к исходным UV координатам ---
    vec2 distortedTexCoord = vTextureCoord + totalUvDisplacement;
    distortedTexCoord = clamp(distortedTexCoord, 0.0, 1.0);

    // --- Чтение цвета из текстуры сцены по искаженным координатам ---
    vec4 originalColor = texture2D(uSampler, distortedTexCoord);

    // --- (Опционально) Изменение цвета на основе силы волны ---
    float colorShiftIntensity = smoothstep(0.0, 0.7, maxRippleStrength);
    vec3 shiftedColor = mix(originalColor.rgb, originalColor.rgb * vec3(0.95, 0.95, 1.0), colorShiftIntensity * 0.65);

    gl_FragColor = vec4(shiftedColor, originalColor.a);

    // --- Отладочные строки ---
    // gl_FragColor = texture2D(uSampler, vTextureCoord); // Оригинал
    // gl_FragColor = originalColor; // Только искажение UV
}