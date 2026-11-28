# Коты против Мышей — WebGL Tower Defense

## Структура проекта

```
cats-vs-mice/
├── index.html                   # Точка входа, UI (меню, магазин башен, дерево улучшений, игра)
├── package.json                 # Скрипт тестов (node --test)
├── cytoscape.min.js             # Визуализация дерева улучшений (skills)
├── gl-matrix-min.js             # Библиотека матриц для WebGL
├── ysdk_settings.js             # Конфиг Яндекс Games SDK
├── css/
│   └── style.css                # UI стили (меню, оверлеи, магазин, дерево навыков, canvas)
├── js/
│   ├── AudioManager.js          # Менеджер звуков и громкости
│   ├── main.js                  # Инициализация, SDK/localStorage, магазин, дерево улучшений, уровни
│   ├── game.js                  # Игровая логика (размещение башен, апгрейды, волны, очки, монеты)
│   ├── GameRenderer.js          # WebGL-рендерер (чанки карты, FBO blit, анимированные спрайты, ауры)
│   ├── tower.js                 # Башни: типы, стрельба, апгрейды, ауры баффов
│   ├── mouse.js                 # Враги: 4 типа мышей, спрайтшит-анимация (4 направления), AI
│   ├── projectile.js            # Снаряды и эффекты попадания
│   └── WaveManager.js           # Менеджер волн (spawn, таймеры, сложность)
├── maps/
│   ├── level1E.json .. level7E.json  # 7 лёгких уровней (Tiled JSON)
│   ├── level11M.json, level12M.json  # 2 средних уровня («Озеро 1», «Озеро 2»)
│   └── forest_demo_*.tsx        # Описание тайлсетов Tiled
├── shaders/
│   ├── aura.vert/.frag          # Аура баффов башен
│   ├── basic.vert/.frag         # Базовые примитивы
│   ├── blit.vert/.frag          # FBO композитинг
│   ├── bubble.vert/.frag        # Пузырьки на паузе / эффекты
│   ├── circle.vert/.frag        # Радиус атаки башни
│   ├── ripple.vert/.frag        # Волновой эффект
│   ├── texture.vert/.frag       # Базовый текстурный шейдер
│   ├── texture_uv.vert/.frag    # Спрайтшит-текстуры с UV-смещением (анимация врагов)
│   └── tilemap.vert/.frag       # Рендер тайловых слоёв карты в чанки
├── public/
│   ├── images/
│   │   ├── anim/
│   │   │   ├── standart_mouse_spritesheet.png  # Анимация обычной/бронированной мыши
│   │   │   ├── speed_mouse_spritesheet.png     # Анимация быстрой мыши-разведчика
│   │   │   └── flying_mouse_spritesheet.png    # Анимация летающей мыши
│   │   ├── fish_paused.png
│   │   ├── forest_demo_terrain.png
│   │   ├── forest_demo_objects.png
│   │   └── sky1.png .. sky8.png
│   ├── sounds/                  # 6 MP3-эффектов (ui_click, tower_placed, start_game, ...)
│   └── текстуры/                # Направленные спрайты башен
├── tests/
│   └── game.test.mjs            # Интеграционные проверки ассетов, карт, шейдеров и конфига анимаций
├── .ai/
│   └── project_structure.md     # Этот файл
├── .github/workflows/
│   └── deploy.yml               # CI/CD: прогон тестов и деплой на GitHub Pages
├── README.md
└── .gitignore
```

## Деплой и тесты

- GitHub Pages: https://ainz-oul-gown.github.io/cats-vs-mice/
- Тесты: `npm test` (`node --test`), проверяют целостность скриптов, 9 карт, спрайтшитов врагов, звуков и шейдеров.
