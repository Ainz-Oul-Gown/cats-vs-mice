# Коты против Мышей — WebGL Tower Defense

## Структура проекта

```
cats-vs-mice/
├── index.html              # Точка входа, HTML-разметка UI
├── gl-matrix-min.js        # Библиотека матриц для WebGL
├── ysdk_settings.js        # Конфиг Яндекс Games SDK (рекламные настройки)
├── css/
│   └── style.css           # UI стили (меню, оверлеи, canvas)
├── js/
│   ├── main.js             # Инициализация, игровой цикл requestAnimationFrame
│   ├── game.js             # Игровая логика (размещение башен, волны, очки)
│   ├── GameRenderer.js     # WebGL-рендерер (тайлы, спрайты, шейдеры)
│   ├── tower.js            # Башни: типы, стрельба, апгрейды
│   ├── mouse.js            # Враги: AI, A* pathfinding, HP
│   ├── projectile.js       # Снаряды и визуальные эффекты
│   ├── path.js             # A* алгоритм на тайловой сетке
│   └── WaveManager.js      # Менеджер волн (spawn, timing, difficulty)
├── maps/
│   ├── level1.json         # Уровень 1: Лес (Tiled JSON)
│   ├── level2.json         # Уровень 2: Пустыня
│   └── level3.json         # Уровень 3: Снег
├── shaders/
│   ├── tilemap.vert/.frag  # Рендер тайловой карты
│   ├── texture.vert/.frag  # Спрайты башен и мышей
│   ├── circle.vert/.frag   # Радиус атаки башни (UI)
│   ├── bubble.vert/.frag   # Частицы при попадании
│   └── ripple.vert/.frag   # Волновой эффект при смерти
├── public/images/
│   ├── forest_demo_terrain.png  # Тайлсет рельефа
│   └── forest_demo_objects.png  # Тайлсет объектов/башен
├── .ai/
│   └── project_structure.md     # Этот файл
├── .github/workflows/
│   └── deploy.yml          # CI/CD: деплой на GitHub Pages
├── README.md
└── .gitignore
```

## Деплой

- GitHub Pages: https://ainz-oul-gown.github.io/cats-vs-mice/
- Платформа: Яндекс Игры (SDK интегрирован, но не обязателен)

## Технологический стек

- WebGL (ручной, без Three.js)
- GLSL шейдеры (5 типов)
- gl-matrix для матриц
- Tiled Map Editor (карты в JSON)
- Yandex Games SDK v2
- Vanilla JS (ES2020+)
- GitHub Actions → GitHub Pages
