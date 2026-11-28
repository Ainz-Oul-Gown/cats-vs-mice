// shaders/aura.frag (Universal Non-Premultiplied Output)
#ifdef GL_ES
precision mediump float;
#endif

varying highp vec2 vTextureCoord;
uniform vec4 uAuraColor; // Цвет будет РАЗНЫМ для каждого прохода!

// --- Параметры Свечения (можно настроить) ---
const float coreRadius = 0.15;
const float coreBrightness = 0.2; // Можно сделать ядро менее ярким
const float glowStartFade = 0.20;
const float glowEndFade = 0.5;
const float edgeSoftness = 0.05;

void main() {
    float dist = distance(vTextureCoord, vec2(0.5));
    float brightnessFactor = 1.0 - smoothstep(0.0, coreRadius, dist);
    vec3 baseGlowColor = mix(uAuraColor.rgb, vec3(1.0), brightnessFactor * coreBrightness);
    float alphaFalloffFactor = 1.0 - smoothstep(glowStartFade, glowEndFade + edgeSoftness, dist);
    float finalAlpha = alphaFalloffFactor * uAuraColor.a;

    if (finalAlpha < 0.001) {
        discard;
    }

    // Выводим НЕПРЕУМНОЖЕННЫЙ цвет
    gl_FragColor = vec4(baseGlowColor, finalAlpha);
}