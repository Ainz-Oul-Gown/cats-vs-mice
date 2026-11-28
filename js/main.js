// js/main.js
( function () { // Начало IIFE

    // --- VVV ДОБАВЛЕНО: Определение типов баффов ЗДЕСЬ VVV ---
    const BUFF_TYPES = {
        DAMAGE: 'damage_multiplier',
        FIRE_RATE: 'fireRate_multiplier'
        // Можно добавить 'range_flat', 'slow_increase' и т.д.
    };
    // Делаем константы доступными глобально для других скриптов (например, tower.js)
    window.BUFF_TYPES = BUFF_TYPES;
    // --- ^^^ ---

    // --- Получаем нужные модули из глобального glMatrix ---
    if ( typeof window.glMatrix === 'undefined' ) {
        console.error("Fatal: gl-matrix library (glMatrix object) not found in main.js. Ensure script loading order.");
        return;
    }
    const { mat4 } = window.glMatrix;

    // --- Глобальные переменные модуля ---
    let ysdkInstance = null;
    let gameInstance = null;
    let canvasElement = null;
    let gl = null;
    let currentLevelPath = null;
    let playerData = {};

    // --- VVV Добавляем инициализацию ЗДЕСЬ VVV ---
    function initializePlayerDataDefaults(data) {
        data.progress = data.progress || {};
        data.gameSettings = data.gameSettings || {}; // Настройки тоже могут быть нужны
        data.coins = data.coins || 0;
        data.unlockedTowers = Array.isArray(data.unlockedTowers) ? data.unlockedTowers : ['standard'];
        if (!data.unlockedTowers.includes('standard')) {
            data.unlockedTowers.push('standard');
        }
        data.upgrades = data.upgrades || {}; // Гарантируем наличие пустого объекта улучшений
        data.savedLevel = data.savedLevel || null; // Последний уровень
        return data;
    }
    playerData = initializePlayerDataDefaults(playerData); // Инициализируем сразу

    let audioManager = null;        // <--- ОСТАВЛЯЕМ (экземпляр AudioManager)
    window.audioManager = null;     // <--- ОСТАВЛЯЕМ (глобальная ссылка)
    let audioInitialized = false;   // <--- ОСТАВЛЯЕМ (флаг инициализации)
    const soundFiles = { // Конфигурация звуковых файлов
        enemy_leaked : { path : 'public/sounds/enemy_leaked.mp3' } ,
        level_failed : { path : 'public/sounds/level_failed.mp3' } ,
        level_complete : { path : 'public/sounds/level_complete.mp3' } ,
        ui_click : { path : 'public/sounds/ui_click.mp3' } , // <--- ПРОВЕРЬТЕ ЭТОТ ПУТЬ
        tower_placed : { path : 'public/sounds/tower_placed.mp3' } ,
        start_game : { path : 'public/sounds/start_game.mp3' }
    };
    window.shaderPrograms = {};    // <--- ОСТАВЛЯЕМ (нужно для WebGL)
    const TOWER_SHOP_CONFIG = {
        'standard': { price: 0, initiallyUnlocked: true }, // Стандартная бесплатна и открыта сразу
        'sniper':   { price: 1500 },  // Мощная, дорогая
        'aoe':      { price: 750 },   // Полезная, средняя цена
        'melee':    { price: 400 },   // Дешевле, т.к. ближний бой
        'slow':     { price: 600 },   // Полезная, но не самая дорогая
        'resource': { price: 1200 },  // Генерирует деньги, должна быть дорогой
        'buff':     { price: 1000 }   // Сильный эффект, высокая цена
    };
     // --- VVV КАРТА ИКОНОК БАШЕН (теперь доступна глобально в модуле) VVV ---
   const iconMap = {
    standard : '🔫' ,
    sniper : '🔭' ,
    aoe : '💥' ,
    melee : '⚔️' ,
    slow : '❄️' ,
    resource : '💰' ,
    buff : '✨'
};


    let skillsOverlay = null; // <<<=== Добавляем ссылку на оверлей
    let skillsOverlayCloseButton = null;
    let skillsDisplayArea = null;
    let skillsOverlayTitle = null;
    let skillsButton = null; // <<<=== Добавляем ссылку на кнопку в меню
    let cyInstance = null;


    let upgradeDetailsModal = null;
    let upgradeDetailsCloseButton = null;
    let upgradeDetailsTitle = null;
    let upgradeDetailsBody = null;
    let upgradeDetailsFooter = null;

    window.UPGRADE_TREES = {
        'standard': { // Пушка
            id: 'tower_standard', name: 'Пушка', icon: iconMap['standard'] || '🔫',
            // Задаем примерные размеры сетки для планирования
            gridSettings: { columns: 7, rows: 5 },
            nodes: [
                // --- Корневой узел (для связи) ---
                // Не отображается как покупка, просто точка старта для раскладки
                // { id: 'std_root', name: 'Пушка', isPlaceholder: true, gridPos: { row: 1, col: 4 } }, // Можно добавить, если нужно для раскладки

                // --- Ветка 1: Урон (Вниз) ---
                {
                    id: 'std_dmg_1', name: 'Калибровка', description: 'Точная настройка механизма, +10% к базовому урону.',
                    cost: 80, requires: [], maxLevel: 3,
                    effectIcon: '💥', type: 'stat_boost', stat: 'damage', value: 0.10, valueType: 'percent', displayValue: '+10% Dmg',
                    gridPos: { row: 2, col: 4 } // Под условным корнем
                },
                {
                    id: 'std_dmg_2', name: 'Тяж. Снаряды', description: 'Использование утяжеленных снарядов, +15% к базовому урону.',
                    cost: 150, requires: ['std_dmg_1'], maxLevel: 3,
                    effectIcon: '💥', type: 'stat_boost', stat: 'damage', value: 0.15, valueType: 'percent', displayValue: '+15% Dmg',
                    gridPos: { row: 3, col: 4 } // Ниже
                },
                {
                    id: 'std_dmg_3', name: 'Разрывные', description: 'Снаряды наносят на 20% больше урона.', // Мощный финальный апгрейд урона
                    cost: 300, requires: ['std_dmg_2'], maxLevel: 1, // Только 1 уровень
                    effectIcon: '🔥', type: 'stat_boost', stat: 'damage', value: 0.20, valueType: 'percent', displayValue: '+20% Dmg',
                    gridPos: { row: 4, col: 4 } // Еще ниже
                },

                // --- Ветка 2: Скорострельность (Влево) ---
                {
                    id: 'std_rate_1', name: 'Смазка', description: 'Улучшенная смазка механизма, +10% к скорострельности.',
                    cost: 90, requires: [], maxLevel: 3,
                    effectIcon: '⏱️', type: 'stat_boost', stat: 'fireRate', value: 0.10, valueType: 'percent', displayValue: '+10% Rate',
                    gridPos: { row: 2, col: 2 } // Слева
                },
                {
                    id: 'std_rate_2', name: 'Автозарядник', description: 'Ускоряет перезарядку, +12% к скорострельности.',
                    cost: 180, requires: ['std_rate_1'], maxLevel: 3,
                    effectIcon: '⏱️', type: 'stat_boost', stat: 'fireRate', value: 0.12, valueType: 'percent', displayValue: '+12% Rate',
                    gridPos: { row: 3, col: 2 } // Ниже
                },
                {
                    id: 'std_double_tap', name: 'Двойной Выстрел', description: 'Небольшой шанс выстрелить два раза подряд.',
                    cost: 400, requires: ['std_rate_2'], maxLevel: 1,
                    effectIcon: '✌️', type: 'new_ability', abilityId: 'std_double_tap', displayValue: 'x2 Шанс',
                    gridPos: { row: 4, col: 2 } // Ниже автозарядника
                },

                // --- Ветка 3: Дальность (Вправо) ---
                {
                    id: 'std_range_1', name: 'Оптика', description: 'Установка простого прицела, +10% к дальности.',
                    cost: 70, requires: [], maxLevel: 2,
                    effectIcon: '🔭', type: 'stat_boost', stat: 'range', value: 0.10, valueType: 'percent', displayValue: '+10% Range',
                    gridPos: { row: 2, col: 6 } // Справа
                },
                {
                    id: 'std_range_2', name: 'Дальномер', description: 'Улучшенный дальномер, +15% к дальности.',
                    cost: 140, requires: ['std_range_1'], maxLevel: 2,
                    effectIcon: '🔭', type: 'stat_boost', stat: 'range', value: 0.15, valueType: 'percent', displayValue: '+15% Range',
                    gridPos: { row: 3, col: 6 } // Ниже
                },

                // --- Ветка 4: Специализация (Требует улучшений из других веток) ---
                {
                    id: 'std_shrapnel', name: 'Шрапнель', description: 'Снаряды разлетаются на осколки, нанося 15% урона в малом радиусе (5 AoE).',
                    cost: 250, requires: ['std_dmg_2', 'std_rate_1'], maxLevel: 1, // Требует Урон II и Скорость I
                    effectIcon: '✨', type: 'new_ability', abilityId: 'std_shrapnel', displayValue: 'Шрапнель',
                    gridPos: { row: 4, col: 3 } // Между ветками урона и скорости
                },
                {
                    id: 'std_armor_piercing', name: 'Бронебойные', description: 'Увеличивает урон по бронированным целям на 25%.',
                    cost: 280, requires: ['std_dmg_2', 'std_range_1'], maxLevel: 1, // Требует Урон II и Дальность I
                    effectIcon: '🔩', type: 'passive_bonus', bonusId: 'armor_piercing', value: 0.25, valueType: 'percent', displayValue: '+25% vs Armor',
                    gridPos: { row: 4, col: 5 } // Между ветками урона и дальности
                },
            ]
        },
        // --- VVV Дерево Снайпера VVV ---
        'sniper': {
            id: 'tower_sniper', name: 'Снайпер', icon: iconMap['sniper'] || '🔭',
            gridSettings: { columns: 5, rows: 4 }, // Пример сетки
            nodes: [
                {
                    id: 'snp_dmg_1', name: 'Урон I', description: 'Увеличение базового урона на 15%.', cost: 150, requires: [], maxLevel: 3,
                    effectIcon: '💥', type: 'stat_boost', stat: 'damage', value: 0.15, valueType: 'percent', displayValue: '+15% Dmg', gridPos: { row: 2, col: 3 }
                },
                {
                    id: 'snp_range_1', name: 'Дальность I', description: 'Увеличение дальности на 10%.', cost: 120, requires: [], maxLevel: 2,
                    effectIcon: '🔭', type: 'stat_boost', stat: 'range', value: 0.10, valueType: 'percent', displayValue: '+10% Range', gridPos: { row: 3, col: 2 }
                },
                {
                    id: 'snp_crit_chance', name: 'Точный выстрел', description: 'Дает 10% шанс нанести критический урон (x1.5).', cost: 300, requires: ['snp_dmg_1'], maxLevel: 1,
                    effectIcon: '🎯', type: 'passive_bonus', bonusId: 'sniper_crit_chance', value: 0.10, valueType: 'percent', displayValue: '10% Crit', gridPos: { row: 3, col: 3 }
                    // Логика крита должна быть в projectile.js или tower.js при расчете урона
                },
                {
                    id: 'snp_crit_dmg', name: 'Усиление крита', description: 'Увеличивает множитель критического урона до x2.0.', cost: 400, requires: ['snp_crit_chance'], maxLevel: 1,
                    effectIcon: '🔥', type: 'passive_bonus', bonusId: 'sniper_crit_damage', value: 2.0, valueType: 'multiplier', displayValue: 'Crit x2.0', gridPos: { row: 4, col: 3 }
                },
                {
                    id: 'snp_air_dmg', name: 'ПВО Заряды', description: 'Увеличивает урон по воздушным целям на 25%.', cost: 250, requires: ['snp_range_1'], maxLevel: 1,
                    effectIcon: '✈️', type: 'passive_bonus', bonusId: 'sniper_air_damage', value: 0.25, valueType: 'percent', displayValue: '+25% vs Air', gridPos: { row: 4, col: 2 }
                },
                {
                    id: 'snp_fast_aim', name: 'Быстрое Прицеливание', description: 'Незначительное увеличение скорости атаки (+5%).', cost: 200, requires: [], maxLevel: 2,
                    effectIcon: '⏱️', type: 'stat_boost', stat: 'fireRate', value: 0.05, valueType: 'percent', displayValue: '+5% Rate', gridPos: { row: 3, col: 4 }
                },
            ]
        },

        // --- VVV Дерево Бомбарды (AoE) VVV ---
        'aoe': {
            id: 'tower_aoe', name: 'Бомбарда', icon: iconMap['aoe'] || '💥',
            gridSettings: { columns: 5, rows: 4 },
            nodes: [
                {
                    id: 'aoe_radius_1', name: 'Радиус I', description: 'Увеличение радиуса взрыва на 15%.', cost: 130, requires: [], maxLevel: 2,
                    effectIcon: '↔️', type: 'stat_boost', stat: 'aoeRadius', value: 0.15, valueType: 'percent', displayValue: '+15% AoE Rad', gridPos: { row: 2, col: 2 }
                },
                {
                    id: 'aoe_dmg_1', name: 'Урон AoE I', description: 'Увеличение урона по площади на 20%.', cost: 160, requires: [], maxLevel: 3,
                    effectIcon: '💥', type: 'stat_boost', stat: 'aoeDamage', value: 0.20, valueType: 'percent', displayValue: '+20% AoE Dmg', gridPos: { row: 2, col: 4 }
                },
                {
                    id: 'aoe_direct_dmg', name: 'Прямое Попадание', description: 'Увеличение урона основной цели на 25%.', cost: 140, requires: ['aoe_dmg_1'], maxLevel: 2,
                    effectIcon: '🎯', type: 'stat_boost', stat: 'damage', value: 0.25, valueType: 'percent', displayValue: '+25% Dmg', gridPos: { row: 3, col: 4 } // Основной урон
                },
                {
                    id: 'aoe_wider_splash', name: 'Большой Взрыв', description: 'Значительное увеличение радиуса взрыва (+25%).', cost: 280, requires: ['aoe_radius_1'], maxLevel: 1,
                    effectIcon: '↔️', type: 'stat_boost', stat: 'aoeRadius', value: 0.25, valueType: 'percent', displayValue: '+25% AoE Rad', gridPos: { row: 3, col: 2 }
                },
                {
                    id: 'aoe_concussion', name: 'Контузия', description: 'Взрывы ненадолго оглушают (замедляя на 80%) врагов на 0.5с.', cost: 350, requires: ['aoe_wider_splash', 'aoe_direct_dmg'], maxLevel: 1,
                    effectIcon: '💫', type: 'new_ability', abilityId: 'aoe_stun', displayValue: 'Стан 0.5с', gridPos: { row: 4, col: 3 }
                    // Потребует добавления логики оглушения в takeDamage или отдельный эффект
                },
            ]
        },

        // --- VVV Дерево Шипов (Melee) VVV ---
        'melee': {
            id: 'tower_melee', name: 'Шипы', icon: iconMap['melee'] || '⚔️',
            gridSettings: { columns: 5, rows: 3 },
            nodes: [
                {
                    id: 'melee_dmg_1', name: 'Заточка', description: '+15% урона шипов.', cost: 100, requires: [], maxLevel: 3,
                    effectIcon: '🔪', type: 'stat_boost', stat: 'damage', value: 0.15, valueType: 'percent', displayValue: '+15% Dmg', gridPos: { row: 2, col: 2 }
                },
                {
                    id: 'melee_rate_1', name: 'Скорость Атаки I', description: '+10% скорости атаки.', cost: 110, requires: [], maxLevel: 3,
                    effectIcon: '⏱️', type: 'stat_boost', stat: 'fireRate', value: 0.10, valueType: 'percent', displayValue: '+10% Rate', gridPos: { row: 2, col: 4 }
                },
                {
                    id: 'melee_cleave', name: 'Круговая Атака', description: 'Атакует всех врагов в радиусе действия одновременно.', cost: 300, requires: ['melee_dmg_1', 'melee_rate_1'], maxLevel: 1,
                    effectIcon: '🔄', type: 'new_ability', abilityId: 'melee_cleave', displayValue: 'Круг. Атака', gridPos: { row: 3, col: 3 }
                    // Потребует изменения логики атаки в tower.js - атаковать всех в радиусе, а не одну цель
                },
                {
                    id: 'melee_armor_break', name: 'Пробитие Брони', description: 'Атаки игнорируют часть брони врага (эффективно +20% урона по бронированным).', cost: 250, requires: ['melee_dmg_1'], maxLevel: 1,
                    effectIcon: '🔩', type: 'passive_bonus', bonusId: 'melee_armor_piercing', value: 0.20, valueType: 'percent', displayValue: '+20% vs Armor', gridPos: { row: 3, col: 2 }
                },
            ]
        },

        // --- VVV Дерево Льда (Slow) VVV ---
        'slow': {
            id: 'tower_slow', name: 'Лёд', icon: iconMap['slow'] || '❄️',
            gridSettings: { columns: 5, rows: 4 },
            nodes: [
                {
                    id: 'slow_factor_1', name: 'Заморозка I', description: 'Увеличивает силу замедления на 10% (относительно базы).', cost: 90, requires: [], maxLevel: 3,
                    effectIcon: '🥶', type: 'stat_boost', stat: 'slowFactor', value: 0.10, valueType: 'percent_of_base', displayValue: '+10% Slow', gridPos: { row: 2, col: 2 } // percent_of_base - особый тип расчета?
                    // Или просто flat: value: 0.05 (добавляем 5% к фактору)
                },
                {
                    id: 'slow_duration_1', name: 'Длительность I', description: 'Увеличивает длительность замедления на 0.5с.', cost: 100, requires: [], maxLevel: 2,
                    effectIcon: '⏳', type: 'stat_boost', stat: 'slowDuration', value: 0.5, valueType: 'flat', displayValue: '+0.5с Dur', gridPos: { row: 2, col: 4 }
                },
                {
                    id: 'slow_splash_1', name: 'Лед. Осколок', description: 'Снаряд наносит 5 урона по площади (25 AoE) при попадании.', cost: 200, requires: ['slow_factor_1'], maxLevel: 1,
                    effectIcon: '🧊', type: 'new_ability', abilityId: 'ice_splash', displayValue: '5 AoE Dmg', gridPos: { row: 3, col: 2 }
                },
                {
                    id: 'slow_range_1', name: 'Дальний Холод', description: '+15% к дальности атаки.', cost: 120, requires: ['slow_duration_1'], maxLevel: 2,
                    effectIcon: '🔭', type: 'stat_boost', stat: 'range', value: 0.15, valueType: 'percent', displayValue: '+15% Range', gridPos: { row: 3, col: 4 }
                },
                {
                    id: 'slow_deep_freeze', name: 'Глубокая Заморозка', description: 'Критически усиленное замедление (+15% к фактору) и увеличенная длительность (+0.7с).', cost: 450, requires: ['slow_splash_1', 'slow_range_1'], maxLevel: 1,
                    effectIcon: '❄️', type: 'multi_stat_boost', displayValue: 'Freeze++', gridPos: { row: 4, col: 3 },
                    // Этот узел применяет несколько бонусов одновременно
                    effects: [
                        { stat: 'slowFactor', value: 0.15, valueType: 'percent_of_base' },
                        { stat: 'slowDuration', value: 0.7, valueType: 'flat' }
                    ]
                },
            ]
        },

        'resource': {
            id: 'tower_resource', name: 'Ферма', icon: iconMap['resource'] || '💰',
            gridSettings: { columns: 5, rows: 4 }, // Пример сетки
            nodes: [
                {
                    id: 'res_rate_1', name: 'Удобрения', description: '+15% к скорости генерации ресурсов.', cost: 120, requires: [], maxLevel: 3,
                    effectIcon: '🌿', type: 'stat_boost', stat: 'resourceRate', value: 0.15, valueType: 'percent', displayValue: '+15% Rate', gridPos: { row: 2, col: 3 }
                },
                {
                    id: 'res_rate_2', name: 'Ирригация', description: 'Дополнительные +20% к скорости генерации.', cost: 250, requires: ['res_rate_1'], maxLevel: 3,
                    effectIcon: '💧', type: 'stat_boost', stat: 'resourceRate', value: 0.20, valueType: 'percent', displayValue: '+20% Rate', gridPos: { row: 3, col: 3 }
                },
                {
                    id: 'res_bonus_start', name: 'Нач. Капитал', description: 'Дает +50 ресурсов в начале каждой волны.', cost: 600, requires: ['res_rate_1'], maxLevel: 1,
                    effectIcon: '$', type: 'passive_bonus', bonusId: 'wave_start_bonus', value: 50, valueType: 'flat', displayValue: '+50$/волна', gridPos: { row: 3, col: 2 }
                    // Потребует логики в WaveManager или Game для добавления ресурсов при старте волны
                },
                {
                    id: 'res_sell_bonus', name: 'Ликвидация', description: 'Увеличивает цену продажи этой фермы на 10% (до 80%).', cost: 200, requires: [], maxLevel: 1,
                    effectIcon: '📈', type: 'passive_bonus', bonusId: 'sell_value_increase', value: 0.10, valueType: 'percent', displayValue: '+10% Sell', gridPos: { row: 3, col: 4 }
                    // Потребует модификации расчета цены продажи в getTotalCost или sellSelectedTower
                },
                {
                    id: 'res_rate_final', name: 'Золотая Жила', description: 'Максимальное ускорение генерации +25%.', cost: 1500, requires: ['res_rate_2', 'res_bonus_start'], maxLevel: 1,
                    effectIcon: '🏆', type: 'stat_boost', stat: 'resourceRate', value: 0.25, valueType: 'percent', displayValue: '+25% Rate', gridPos: { row: 4, col: 3 }
                },
            ]
        },

        // --- VVV Дерево Ауры (Buff) VVV ---
        'buff': {
            id: 'tower_buff', name: 'Аура', icon: iconMap['buff'] || '✨',
            gridSettings: { columns: 5, rows: 4 },
            nodes: [
                {
                    id: 'buff_value_1', name: 'Усиление I', description: '+10% к силе эффекта ауры (относительно базы).', cost: 180, requires: [], maxLevel: 3,
                    effectIcon: '💪', type: 'stat_boost', stat: 'buffValue', value: 0.10, valueType: 'percent_of_base', displayValue: '+10% Power', gridPos: { row: 2, col: 3 }
                    // percent_of_base: +10% от базовых 18% = +1.8% к итоговому значению
                },
                {
                    id: 'buff_radius_1', name: 'Радиус I', description: '+15% к радиусу действия ауры.', cost: 150, requires: [], maxLevel: 2,
                    effectIcon: '↔️', type: 'stat_boost', stat: 'buffRadius', value: 0.15, valueType: 'percent', displayValue: '+15% Radius', gridPos: { row: 3, col: 2 }
                },
                {
                    id: 'buff_radius_2', name: 'Радиус II', description: 'Дополнительные +20% к радиусу действия.', cost: 280, requires: ['buff_radius_1'], maxLevel: 2,
                    effectIcon: '↔️', type: 'stat_boost', stat: 'buffRadius', value: 0.20, valueType: 'percent', displayValue: '+20% Radius', gridPos: { row: 4, col: 2 }
                },
                {
                    id: 'buff_dual_effect', name: 'Двойной Эффект',
                    description: 'Разблокирует режим, в котором аура усиливает и Урон, и Скорость одновременно (сила каждого 70%).', // Изменено описание
                    cost: 600, requires: ['buff_value_1', 'buff_radius_1'], maxLevel: 1,
                    effectIcon: '🔄',
                    type: 'unlock_mode', // <<< Изменен ТИП улучшения
                    modeId: 'dual',      // <<< ID режима, который разблокируется
                    displayValue: 'Разбл. Урон+Скорость', // Изменено отображение
                    gridPos: { row: 3, col: 4 }
                },
                {
                    id: 'buff_value_2', name: 'Усиление II', description: 'Значительное усиление эффекта ауры (+15% от базы).', cost: 350, requires: ['buff_value_1'], maxLevel: 3,
                    effectIcon: '💪', type: 'stat_boost', stat: 'buffValue', value: 0.15, valueType: 'percent_of_base', displayValue: '+15% Power', gridPos: { row: 2, col: 4 } // Правее первого усиления
                },
            ]
        },

        'base': { // База
            id: 'base', name: 'База', icon: '🏠',
            // Информация о сетке для визуализации (можно настроить)
            gridSettings: { columns: 7, rows: 5 },
            nodes: [
                // --- Центральный узел ---
                {
                    id: 'base_root', name: 'База', description: 'Ваша главная структура.',
                    cost: 0, requires: [], maxLevel: 0, isPlaceholder: true,
                    effectIcon: '🏠', displayValue: '',
                    gridPos: { row: 3, col: 4 } // Центр сетки 7x5
                },

                // --- Ветка 1: Прочность (Вниз) ---
                {
                    id: 'base_hp_1', name: 'Укрепление I', description: 'Увеличивает макс. здоровье базы.',
                    cost: 150, requires: [], maxLevel: 1, // Связь с корнем неявная
                    effectIcon: '❤️', type: 'stat_boost', stat: 'maxHealth', value: 5, valueType: 'flat', displayValue: '+5 HP',
                    gridPos: { row: 4, col: 4 } // Прямо под корнем
                },
                {
                    id: 'base_hp_2', name: 'Укрепление II', description: 'Дополнительное здоровье базы.',
                    cost: 300, requires: ['base_hp_1'], maxLevel: 1,
                    effectIcon: '❤️', type: 'stat_boost', stat: 'maxHealth', value: 8, valueType: 'flat', displayValue: '+8 HP',
                    gridPos: { row: 5, col: 4 } // Ниже Укрепления I
                },
                {
                    id: 'base_hp_3', name: 'Тяжёлая Броня', description: 'Значительное увеличение здоровья базы.',
                    cost: 600, requires: ['base_hp_2'], maxLevel: 1,
                    effectIcon: '🧱', type: 'stat_boost', stat: 'maxHealth', value: 12, valueType: 'flat', displayValue: '+12 HP',
                    gridPos: { row: 5, col: 5 } // Правее и ниже Укрепления II
                },

                // --- Ветка 2: Защита (Влево) ---
                {
                    id: 'base_shield_1', name: 'Лёгкий Щит', description: 'Создает слабый щит (25 HP), поглощающий урон. Медленно перезаряжается между волнами.',
                    cost: 400, requires: ['base_hp_1'], maxLevel: 1,
                    effectIcon: '🛡️', type: 'new_ability', abilityId: 'base_shield_light', displayValue: 'Щит 25',
                    gridPos: { row: 3, col: 2 } // Слева от корня, на той же линии
                },
                {
                    id: 'base_shield_regen_1', name: 'Ускоритель Щита', description: 'Увеличивает скорость перезарядки щита между волнами.',
                    cost: 350, requires: ['base_shield_1'], maxLevel: 1,
                    effectIcon: '♻️', type: 'passive_ability', abilityId: 'base_shield_regen', displayValue: 'Реген Щита+',
                    gridPos: { row: 4, col: 2 } // Под щитом
                },
                {
                    id: 'base_shield_2', name: 'Тяжёлый Щит', description: 'Значительно более прочный щит (75 HP).',
                    cost: 900, requires: ['base_shield_regen_1'], maxLevel: 1,
                    effectIcon: '🛡️', type: 'upgrade_ability', abilityId: 'base_shield_heavy', displayValue: 'Щит 75',
                    gridPos: { row: 2, col: 2 } // Над ускорителем
                },


                // --- Ветка 3: Самооборона (Вправо) ---
                {
                    id: 'base_turret_1', name: 'Мини-Турель', description: 'Устанавливает слабую турель с низкой скорострельностью.',
                    cost: 750, requires: ['base_hp_1'], maxLevel: 1,
                    effectIcon: '🎯', type: 'new_ability', abilityId: 'base_turret_mini', displayValue: 'Турель I',
                    gridPos: { row: 3, col: 6 } // Справа от корня
                },
                {
                    id: 'base_turret_rate_1', name: 'Скорострельность', description: 'Увеличивает скорость стрельбы турели базы.',
                    cost: 500, requires: ['base_turret_1'], maxLevel: 1,
                    effectIcon: '⏱️', type: 'upgrade_ability_stat', abilityId: 'base_turret', stat: 'fireRate', value: 0.2, valueType: 'percent', displayValue: 'Rate+', // Улучшаем стат существующей способности
                    gridPos: { row: 2, col: 6 } // Над турелью
                },
                {
                    id: 'base_turret_dmg_1', name: 'Урон Турели', description: 'Увеличивает урон турели базы.',
                    cost: 600, requires: ['base_turret_1'], maxLevel: 1,
                    effectIcon: '💥', type: 'upgrade_ability_stat', abilityId: 'base_turret', stat: 'damage', value: 5, valueType: 'flat', displayValue: 'Dmg+',
                    gridPos: { row: 4, col: 6 } // Под турелью
                },


                // --- Ветка 4: Поддержка (Вверх) ---
                {
                    id: 'base_repair_1', name: 'Нано-Ремонт', description: 'Медленно восстанавливает 1 HP базы каждые 60 секунд.',
                    cost: 500, requires: [], maxLevel: 1, // Связь с корнем неявная
                    effectIcon: '🔧', type: 'passive_ability', abilityId: 'base_repair_slow', displayValue: 'Ремонт',
                    gridPos: { row: 2, col: 4 } // Над корнем
                },
                {
                    id: 'base_resource_1', name: 'Склад', description: 'Немного увеличивает стартовые ресурсы на 10%.', // Пример экономического бонуса
                    cost: 300, requires: ['base_repair_1'], maxLevel: 1,
                    effectIcon: '💰', type: 'passive_bonus', bonusId: 'starting_resources', value: 0.1, valueType: 'percent', displayValue: '+10% старт $',
                    gridPos: { row: 1, col: 4 } // Над ремонтом
                },
                // Можно добавить улучшение ремонта, но оно будет дорогим или потребует много других апгрейдов
                {
                    id: 'base_repair_2', name: 'Улучшенный Ремонт', description: 'Восстанавливает 1 HP каждые 45 секунд.',
                    cost: 1500, requires: ['base_repair_1', 'base_hp_3'], maxLevel: 1, // Дороже и требует прокачки HP
                    effectIcon: '🔧', type: 'upgrade_ability', abilityId: 'base_repair_medium', displayValue: 'Ремонт+',
                    gridPos: { row: 1, col: 3 } // Левее и выше склада
                },
            ]
        },
        // ... (остальные) ...
    };



    // --- DOM Элементы ---

    const loadingOverlay = document.getElementById('loading-overlay');
    const mainMenuScreen = document.getElementById('main-menu');
    const levelSelectOverlay = document.getElementById('level-select-overlay');
    const levelSelectOverlayCloseButton = document.getElementById('level-select-overlay-close-button');
    const gameContainer = document.getElementById('game-container');
    const sdkStatusDiv = document.getElementById('sdk-status');
    const inGamePauseMenu = document.getElementById('in-game-pause-menu');
    const settingsOverlay = document.getElementById('settings-overlay');
    const settingsOverlayCloseButton = document.getElementById('settings-overlay-close-button');
    const resetProgressButton = document.getElementById('reset-progress-button');
    const shopButton = document.getElementById('shop-button');
    const shopOverlay = document.getElementById('shop-overlay');
    const shopOverlayCloseButton = document.getElementById('shop-overlay-close-button');
    const shopGrid = document.getElementById('shop-grid');
    const shopCoinsValue = document.getElementById('shop-coins-value');
    const uiSpeedButton1x = document.getElementById('ui-speed-1x');
    const uiSpeedButton2x = document.getElementById('ui-speed-2x');
    const uiSpeedButton3x = document.getElementById('ui-speed-3x');
    const uiSpeedButtons = { // Сохраняем их в объекте для удобства
        1 : uiSpeedButton1x ,
        2 : uiSpeedButton2x ,
        3 : uiSpeedButton3x ,
    };

// Кнопки главного меню
    const startNewGameButton = document.getElementById('start-new-game-button');
    const continueGameButton = document.getElementById('continue-game-button');
    const levelSelectButton = document.getElementById('level-select-button');
    const settingsButton = document.getElementById('settings-button'); // Кнопка в главном меню

// Экран выбора уровня (элементы ВНУТРИ оверлея)
    const levelGrid = document.getElementById('level-grid');
    const levelSelectBackButton = document.getElementById('level-select-back-button');

// Элементы управления настройками (внутри оверлея)
    const volumeMasterSlider = document.getElementById('volume-master');
    const volumeMasterValue = document.getElementById('volume-master-value');
    const volumeMusicSlider = document.getElementById('volume-music');
    const volumeMusicValue = document.getElementById('volume-music-value');
    const volumeSfxSlider = document.getElementById('volume-sfx');
    const volumeSfxValue = document.getElementById('volume-sfx-value');
    const qualitySelect = document.getElementById('quality-toggle');
    const muteToggleButton = document.getElementById('mute-toggle-button');
    const showFpsToggle = document.getElementById('show-fps-toggle'); // Чекбокс
    const uiFpsContainer = document.querySelector('.ui-top-left'); // Контейнер FPS
    const pauseAnimToggle = document.getElementById('pause-anim-toggle');
    const autoSpeedX1Toggle = document.getElementById('auto-speed-x1-toggle'); // <-- ДОБАВЛЕНО: Ссылка на новый чекбокс

// Кнопки внутриигрового меню паузы
    const resumeGameButton = document.getElementById('resume-game-button');
    const inGameSettingsButton = document.getElementById('in-game-settings-button'); // Кнопка в меню паузы
    const exitToMainMenuButton = document.getElementById('exit-to-main-menu-button');

// Кнопки игрового UI
    const uiPauseButton = document.getElementById('ui-pause-button'); // Кнопка ⏸️
    const uiOpenPauseMenuButton = document.getElementById('ui-open-pause-menu-button'); // Кнопка "Меню"

// Оверлеи конца игры
    const winScreen = document.getElementById('win-screen');
    const loseScreen = document.getElementById('lose-screen');

// Кнопки экрана победы
    const winRetryButton = document.getElementById('win-retry-button');
    const winNextLevelButton = document.getElementById('win-next-level-button');
    const winMainMenuButton = document.getElementById('win-main-menu-button');

// Кнопки экрана поражения
    const loseRetryButton = document.getElementById('lose-retry-button');
    const loseReviveButton = document.getElementById('lose-revive-button');
    const loseMainMenuButton = document.getElementById('lose-main-menu-button');

// Панель выбора башен
    const towerSelectionPanel = document.getElementById('tower-selection-panel');
    const towerListContainer = document.getElementById('tower-list');
    const toggleTowerPanelButton = document.getElementById('toggle-tower-panel-button');

//Прокачка навыков
    skillsOverlay = document.getElementById('skills-overlay');
    skillsOverlayCloseButton = document.getElementById('skills-overlay-close-button');
    skillsDisplayArea = document.getElementById('skills-display-area');
    skillsOverlayTitle = document.getElementById('skills-overlay-title');
    skillsButton = document.getElementById('skills-button');

    upgradeDetailsModal = document.getElementById('upgrade-details-modal');
    upgradeDetailsCloseButton = document.getElementById('upgrade-details-close-button');
    upgradeDetailsTitle = document.getElementById('upgrade-details-title');
    upgradeDetailsBody = document.getElementById('upgrade-details-body');
    upgradeDetailsFooter = document.getElementById('upgrade-details-footer');


    const MOUSE_SPRITESHEET_PATHS = {
        standard: 'public/images/anim/standart_mouse_spritesheet.png', // Твой старый спрайт
        armored:  'public/images/anim/standart_mouse_spritesheet.png',
        scout:    'public/images/anim/speed_mouse_spritesheet.png',
        flying:   'public/images/anim/flying_mouse_spritesheet.png'
    };


    // --- Список доступных уровней ---
    // Сделай это глобальным, чтобы Game.js мог получить доступ
    window.availableLevels = [
        { path : 'maps/level1E.json' , name : 'Начало' , difficulty : 1 , baseReward: 150000 } ,
        { path : 'maps/level2E.json' , name : 'Ферма 1' , difficulty : 1 , baseReward: 150 } ,
        { path : 'maps/level3E.json' , name : 'Ферма 2' , difficulty : 1 , baseReward: 150} ,
        { path : 'maps/level4E.json' , name : 'Перекресток' , difficulty : 1 , baseReward: 150} ,
        { path : 'maps/level5E.json' , name : 'Каскад' , difficulty : 1 , baseReward: 150} ,
        { path : 'maps/level6E.json' , name : 'NoName' , difficulty : 1 , baseReward: 150} ,
        { path : 'maps/level7E.json' , name : 'NoName' , difficulty : 1 , baseReward: 150} ,
        { path : 'maps/level11M.json' , name : 'Озеро 1' , difficulty : 2 , baseReward: 300} ,
        { path : 'maps/level12M.json' , name : 'Озеро 2' , difficulty : 2 , baseReward: 300} ,
    ];
    const defaultStartLevel = window.availableLevels.length > 0 ? window.availableLevels[ 0 ].path : null;
    const MAX_STARS = 3; // Максимальное количество звезд

    // --- Вспомогательные функции WebGL ---

    /**
     * Создает и возвращает DOM-элемент (UL) со списком активных модификаций
     * (не-статистических улучшений из дерева) для указанной башни.
     * @param {Tower} tower - Экземпляр башни.
     * @returns {HTMLUListElement | null} - Элемент UL со списком или null, если модификаций нет.
     */
    function createModificationsList(tower) {
        if (!tower || !playerData?.upgrades || !window.UPGRADE_TREES) {
            return null;
        }

        const towerType = tower.type;
        const towerUpgrades = playerData.upgrades[towerType] || {};
        const modifications = []; // Массив для хранения имен модификаций

        for (const nodeId in towerUpgrades) {
            if (towerUpgrades[nodeId] > 0) { // Если улучшение куплено (уровень > 0)
                const nodeData = window.UPGRADE_TREES[towerType]?.nodes.find(n => n.id === nodeId);
                if (nodeData) {
                    // Добавляем только НЕ 'stat_boost' типы
                    if (nodeData.type !== 'stat_boost' && nodeData.type !== 'unlock_mode') {
                        modifications.push(nodeData.name || nodeId);
                    }
                }
            }
        }

        // Если нет модификаций, возвращаем null
        if (modifications.length === 0) {
            return null;
        }

        // Создаем список UL
        const modsList = document.createElement('ul');
        modsList.classList.add('current-stats-list'); // Используем тот же базовый класс для стилей li
        modsList.classList.add('modifications-list'); // Добавляем свой класс для специфичных стилей

        // Добавляем заголовок для модификаций
        const modsTitle = document.createElement('p');
        modsTitle.classList.add('modifications-title'); // Класс для заголовка
        modsTitle.textContent = "Активные модификации:";
        modsList.appendChild(modsTitle); // Добавляем заголовок ПЕРЕД элементами списка

        // Добавляем каждую модификацию как элемент списка
        modifications.forEach(modName => {
            const li = document.createElement('li');
            li.classList.add('modification-item'); // Используем существующий класс
            // Отображаем только название модификации
            li.innerHTML = `<span class="stat-value modification-value">${modName}</span>`;
            modsList.appendChild(li);
        });

        return modsList;
    } // Конец createModificationsList

    /**
     * Вспомогательная функция для конвертации числа в римские цифры (упрощенная).
     * @param {number} num - Число (уровень).
     * @returns {string} - Римская цифра или арабская, если > 10.
     */
    function romanize(num) {
        if (num < 1 || num > 10) return num.toString(); // Ограничимся 10 уровнями для простоты
        const lookup = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X' };
        return lookup[num] || num.toString();
    }


    /** Показывает оверлей улучшений и заполняет список */
    function showSkillsOverlay() {
        if (!skillsOverlay) {
            console.error("Элемент #skills-overlay не найден!");
            return;
        }
        populateSkillsList(); // Заполняем список
        skillsOverlay.classList.remove('hidden');
        skillsOverlay.classList.add('visible');
        console.log("Показан оверлей улучшений.");
    }

    /** Скрывает оверлей улучшений */
    function hideSkillsOverlay() {
        if (audioManager) audioManager.playSound('ui_click');
        if (skillsOverlay) {
            skillsOverlay.classList.remove('visible');
            skillsOverlay.classList.add('hidden');
            console.log("Скрыт оверлей улучшений.");
        }
    }

    /** Заполняет область #skills-display-area списком улучшаемых элементов */
    function populateSkillsList() {
        if (!skillsDisplayArea || !window.UPGRADE_TREES || !skillsOverlay) { // Добавили проверку skillsOverlay
            console.error("populateSkillsList: Необходимые элементы DOM или UPGRADE_TREES не найдены!");
            if (skillsDisplayArea) skillsDisplayArea.innerHTML = '<p>Ошибка загрузки данных улучшений.</p>';
            return;
        }

        // --- VVV Удаляем кнопку "Назад", если она существует VVV ---
        // Ищем кнопку внутри родителя skillsDisplayArea (т.е., в skills-content)
        const parentContent = skillsDisplayArea.parentElement; // Получаем skills-content
        if (parentContent) {
            const existingBackButton = parentContent.querySelector('.skills-back-button');
            if (existingBackButton) {
                console.log("Удаляем старую кнопку 'Назад'");
                existingBackButton.remove();
            }
        }
        // --- ^^^ ---

        skillsDisplayArea.innerHTML = ''; // Очищаем ТОЛЬКО область отображения
        if (skillsOverlayTitle) skillsOverlayTitle.textContent = "Улучшения"; // Стандартный заголовок

        // 1. Добавляем Базу
        const baseData = window.UPGRADE_TREES['base'];
        if (baseData) {
            const baseItem = createSkillListItem('base', baseData.name, baseData.icon);
            skillsDisplayArea.appendChild(baseItem);
        }

        // 2. Добавляем Разблокированные Башни
        const unlockedTowers = playerData?.unlockedTowers || ['standard']; // Гарантируем массив
        unlockedTowers.forEach(towerType => {
            const towerTreeData = window.UPGRADE_TREES[towerType]; // Ищем дерево по типу башни
            if (towerTreeData) {
                const towerItem = createSkillListItem(towerType, towerTreeData.name, towerTreeData.icon);
                skillsDisplayArea.appendChild(towerItem);
            } else {
                // Если для разблокированной башни нет дерева улучшений (ошибка конфига)
                const towerConfig = window.TOWER_TYPES[towerType];
                const itemName = towerConfig?.name || towerType;
                const itemIcon = iconMap[towerType] || '?';
                const towerItem = createSkillListItem(towerType, itemName, itemIcon, true); // Помечаем как недоступное
                skillsDisplayArea.appendChild(towerItem);
                console.warn(`populateSkillsList: Не найдено дерево улучшений для разблокированной башни "${towerType}".`);
            }
        });

        // 3. Добавляем Скиллы (пока заглушки)
        // TODO: Заменить на итерацию по playerData.unlockedSkills когда они появятся
        const skillDataFireball = window.UPGRADE_TREES['skill_fireball'];
        if (skillDataFireball) {
            const skillItem = createSkillListItem('skill_fireball', skillDataFireball.name, skillDataFireball.icon, true); // Помечаем как недоступное пока
            skillsDisplayArea.appendChild(skillItem);
        }
        const skillDataReinforce = window.UPGRADE_TREES['skill_reinforce'];
        if (skillDataReinforce) {
            const skillItem = createSkillListItem('skill_reinforce', skillDataReinforce.name, skillDataReinforce.icon, true); // Помечаем как недоступное пока
            skillsDisplayArea.appendChild(skillItem);
        }

        // Удаляем кнопку "Назад", если она была добавлена ранее
        const existingBackButton = skillsDisplayArea.querySelector('.skills-back-button');
        if (existingBackButton) existingBackButton.remove();

    }

    /**
     * Вспомогательная функция для создания DOM-элемента для списка улучшений.
     * @param {string} itemId - ID элемента (e.g., 'base', 'tower_standard', 'skill_fireball').
     * @param {string} name - Отображаемое имя.
     * @param {string} icon - Иконка (символ).
     * @param {boolean} [disabled=false] - Сделать ли элемент неактивным (для будущих скиллов).
     * @returns {HTMLElement} - Созданный DOM-элемент.
     */
    function createSkillListItem(itemId, name, icon, disabled = false) {
        const itemDiv = document.createElement('div');
        itemDiv.classList.add('skill-list-item');
        itemDiv.dataset.itemId = itemId; // Сохраняем ID

        const iconSpan = document.createElement('span');
        iconSpan.classList.add('skill-item-icon');
        iconSpan.textContent = icon || '?';
        itemDiv.appendChild(iconSpan);

        const nameSpan = document.createElement('span');
        nameSpan.classList.add('skill-item-name');
        nameSpan.textContent = name || itemId;
        itemDiv.appendChild(nameSpan);

        // TODO: Добавить отображение прогресса прокачки (e.g., "3/10")
        // const progressSpan = document.createElement('span');
        // progressSpan.classList.add('skill-item-progress');
        // progressSpan.textContent = calculateUpgradeProgress(itemId); // Нужна функция расчета
        // itemDiv.appendChild(progressSpan);

        if (disabled) {
            itemDiv.style.opacity = '0.6';
            itemDiv.style.cursor = 'not-allowed';
            itemDiv.title = "Скоро!";
        } else {
            // Добавляем обработчик клика только для активных элементов
            itemDiv.addEventListener('click', () => {
                if (audioManager) audioManager.playSound('ui_click');
                showUpgradeTree(itemId); // Вызываем показ дерева улучшений
            });
        }

        return itemDiv;
    }

    /**
     * Показывает дерево улучшений для выбранного элемента (ЗАГЛУШКА).
     * @param {string} itemId - ID элемента ('base', 'tower_standard', etc.).
     */
    function showUpgradeTree(itemId) {
        console.log(`Отображение дерева улучшений (Cytoscape) для: ${itemId}`);
        if (!skillsDisplayArea || !window.UPGRADE_TREES || !skillsOverlay || typeof cytoscape === 'undefined') {
            console.error("showUpgradeTree: Необходимые элементы DOM, UPGRADE_TREES или библиотека Cytoscape не найдены!");
            if (skillsDisplayArea) skillsDisplayArea.innerHTML = '<p>Ошибка загрузки библиотеки визуализации.</p>';
            return;
        }
        const treeData = window.UPGRADE_TREES[itemId];
        if (!treeData) {
            console.error(`showUpgradeTree: Не найдены данные для itemId "${itemId}"`);
            skillsDisplayArea.innerHTML = '<p>Ошибка: Данные улучшений не найдены.</p>';
            return;
        }
        const purchasedNodes = playerData?.upgrades?.[itemId] || {};

        if (skillsOverlayTitle) skillsOverlayTitle.textContent = `Улучшения: ${treeData.name}`;
        skillsDisplayArea.innerHTML = ''; // Очищаем область

        // --- 1. Создаем контейнер для Cytoscape ---
        const cyContainer = document.createElement('div');
        cyContainer.id = 'cy-upgrade-tree'; // ID для стилизации и инициализации
        cyContainer.style.width = '100%';
        cyContainer.style.height = '100%'; // Занимает всю высоту #skills-display-area
        cyContainer.style.minHeight = '400px'; // Гарантируем минимальную высоту
        skillsDisplayArea.appendChild(cyContainer);

        // --- 2. Подготовка данных для Cytoscape ---
        const elements = [];
        let rootNodeId = `${itemId}_root`; // Генерируем ID для корневого узла

        // Добавляем корневой узел (визуальное представление базы/башни)
        elements.push({
            group: 'nodes',
            data: {
                id: rootNodeId,
                name: treeData.name,
                icon: treeData.icon || '?',
                isRoot: true, // Помечаем как корень
                state: 'root'
            }
        });

        // Добавляем узлы улучшений
        treeData.nodes.forEach(node => {
            const nodeId = node.id;
            const currentLevel = purchasedNodes[nodeId] || 0;
            const maxLevel = node.maxLevel || 1;
            const isPurchased = currentLevel > 0;
            const isMaxLevel = currentLevel >= maxLevel;
            const areReqsMet = node.requires?.every(reqId => (purchasedNodes[reqId] || 0) >= 1) ?? true;

            let nodeState = 'locked';
            if (areReqsMet) {
                nodeState = isMaxLevel ? 'purchased-max' : (isPurchased ? 'purchased' : 'available');
            }

            elements.push({
                group: 'nodes',
                data: {
                    id: nodeId,
                    name: node.name,
                    icon: node.effectIcon || '',
                    displayValue: node.displayValue || '',
                    level: currentLevel,
                    maxLevel: maxLevel,
                    cost: node.cost, // Сохраняем цену в данных узла
                    state: nodeState,
                    // Сохраняем полные данные узла для обработчика клика
                    fullData: node
                }
            });

            // Добавляем ребра (связи)
            if (node.requires && node.requires.length > 0) {
                node.requires.forEach(reqId => {
                    // Проверяем, существует ли узел зависимости в ЭТОМ дереве
                    if (treeData.nodes.some(n => n.id === reqId)) {
                        elements.push({
                            group: 'edges',
                            data: {
                                id: `edge_${reqId}_${nodeId}`,
                                source: reqId, // Откуда идет ребро
                                target: nodeId  // Куда идет ребро
                            }
                        });
                    } else {
                        console.warn(`Зависимость ${reqId} для узла ${nodeId} не найдена в дереве ${itemId}. Ребро не создано.`);
                    }
                });
            } else {
                // Если нет зависимостей, связываем с корневым узлом
                elements.push({
                    group: 'edges',
                    data: {
                        id: `edge_root_${nodeId}`,
                        source: rootNodeId, // От корня
                        target: nodeId
                    }
                });
            }
        });

        // --- 3. Инициализация Cytoscape ---
        try {
            // Уничтожаем предыдущий экземпляр, если он был
            if (cyInstance) {
                cyInstance.destroy();
                cyInstance = null;
            }

            cyInstance = cytoscape({
                container: cyContainer, // Указываем контейнер
                elements: elements,     // Наши узлы и ребра
                style: [ // --- Стили для узлов и ребер ---
                    { // Базовый стиль узла
                        selector: 'node',
                        style: {
                            'background-color': '#666', // Цвет фона по умолчанию
                            'border-width': 2,
                            'border-color': '#888',
                            'width': '75px', // Размер узла
                            'height': '75px',
                            'label': 'data(name)', // Показываем короткое имя
                            'text-valign': 'bottom',
                            'text-halign': 'center',
                            'font-size': '10px',
                            'color': '#ddd',
                            'text-margin-y': 5,
                            'text-wrap': 'wrap', // Перенос текста метки
                            'text-max-width': '70px',
                            // --- VVV Иконка внутри узла ---
                            'background-fit': 'contain', // Масштабировать иконку, чтобы влезла
                            'background-clip': 'none',
                            'background-image': (ele) => {
                                // Попытка отобразить иконку как текст (если это emoji)
                                // Для реальных иконок нужен base64 или URL
                                const iconChar = ele.data('icon');
                                if (iconChar) {
                                    // Этот способ работает не всегда надежно для emoji
                                    // Лучше использовать реальные URL или base64
                                    const canvas = document.createElement('canvas');
                                    canvas.width = 64; canvas.height = 64;
                                    const ctx = canvas.getContext('2d');
                                    ctx.font = '48px sans-serif'; // Размер emoji
                                    ctx.textAlign = 'center';
                                    ctx.textBaseline = 'middle';
                                    ctx.fillText(iconChar, 32, 38); // Позиционируем
                                    try { return canvas.toDataURL('image/png'); }
                                    catch(e) { return 'none'; } // Fallback
                                }
                                return 'none';
                            },
                            'background-opacity': 0.7 // Делаем иконку полупрозрачной
                        }
                    },
                    { // Стиль корневого узла
                        selector: 'node[?isRoot]',
                        style: {
                            'background-color': '#557', // Другой цвет для корня
                            'border-color': '#88a',
                            'width': '85px',
                            'height': '85px',
                            'font-size': '12px',
                            'font-weight': 'bold',
                            'color': '#fff',
                            'background-opacity': 0.9 // Иконка корня виднее
                        }
                    },
                    { // Стиль купленных узлов (не макс. уровень)
                        selector: 'node[state = "purchased"]',
                        style: {
                            'background-color': '#363',
                            'border-color': '#6a6',
                            'border-style': 'solid',
                        }
                    },
                    { // Стиль купленных узлов (макс. уровень)
                        selector: 'node[state = "purchased-max"]',
                        style: {
                            'background-color': '#282',
                            'border-color': '#4CAF50', // Ярче рамка
                            'border-width': 3,
                            'opacity': 0.9, // Немного прозрачнее
                            // Можно добавить 'overlay-opacity': 0 для скрытия уровня, если мешает
                        }
                    },
                    { // Стиль доступных узлов
                        selector: 'node[state = "available"]',
                        style: {
                            'background-color': '#664',
                            'border-color': '#aa6',
                            'border-style': 'dashed', // Пунктирная рамка
                        }
                    },
                    { // Стиль заблокированных узлов
                        selector: 'node[state = "locked"]',
                        style: {
                            'background-color': '#533',
                            'border-color': '#844',
                            'opacity': 0.6, // Полупрозрачные
                            'label': '', // Скрываем название у заблокированных
                            'background-image-opacity': 0.3 // Иконка почти не видна
                        }
                    },
                    { // Стиль ребер
                        selector: 'edge',
                        style: {
                            'width': 2,
                            'line-color': '#666',
                            'target-arrow-shape': 'none', // Без стрелок
                            'curve-style': 'bezier' // Плавные кривые
                        }
                    },
                    { // Стиль для выбранного узла (при клике/тапе)
                        selector: 'node:selected',
                        style: {
                            'border-width': 4,
                            'border-color': '#fff'
                        }
                    }
                ],

                layout: { // Раскладка
                    name: 'breadthfirst',
                    roots: `#${rootNodeId}`,
                    padding: 40, // Увеличим отступ
                    spacingFactor: 1.3, // Увеличим расстояние
                    directed: true,
                    grid: false,
                    avoidOverlap: true,
                    nodeDimensionsIncludeLabels: true // Включаем метки в расчеты раскладки
                },

                // Настройки взаимодействия
                zoom: 1, minZoom: 0.15, maxZoom: 2.5, // Скорректируем пределы зума
                zoomingEnabled: true, userZoomingEnabled: true,
                panningEnabled: true, userPanningEnabled: true,
                boxSelectionEnabled: false,
                autoungrabify: true, // Запрещаем перетаскивание
                autounselectify: false
            });

            // --- 4. Добавляем обработчик клика (или тапа) по узлу ---
            cyInstance.on('tap', 'node', (event) => {
                const nodeElement = event.target;
                const nodeData = nodeElement.data();

                // Игнорируем клики по корневому узлу
                if (nodeData.isRoot) return;

                // --- VVV ИСПРАВЛЕНИЕ VVV ---
                // Используем другое имя для переменной внутри обработчика,
                // чтобы не затенять параметр внешней функции.
                // В fallback части (|| itemId) теперь правильно используется
                // параметр itemId из внешней функции showUpgradeTree.
                const nodeItemId = nodeData.fullData?.itemId || itemId;
                // --- ^^^ КОНЕЦ ИСПРАВЛЕНИЯ ^^^ ---

                const nodeId = nodeData.id;
                const state = nodeData.state;
                const currentLevel = nodeData.level || 0;

                console.log(`Tap on node: ${nodeId}, State: ${state}, Level: ${currentLevel}`);
                // Используем новое имя переменной при вызове модального окна
                showUpgradeDetailsModal(nodeItemId, nodeId, state, currentLevel); // <<<=== ИЗМЕНЕНО ЗДЕСЬ
            });

            // --- 5. Добавляем кнопку "Назад" ---
            const parentContent = skillsDisplayArea.parentElement;
            if (parentContent) {
                const existingBackButton = parentContent.querySelector('.skills-back-button');
                if (!existingBackButton) {
                    const backButton = document.createElement('button');
                    backButton.textContent = '‹ Назад к списку';
                    backButton.classList.add('skills-back-button');
                    backButton.addEventListener('click', () => {
                        if (audioManager) audioManager.playSound('ui_click');
                        if (cyInstance) { cyInstance.destroy(); cyInstance = null; } // Уничтожаем граф при возврате
                        populateSkillsList();
                    });
                    parentContent.appendChild(backButton);
                }
            }

        } catch (error) {
            console.error("Ошибка инициализации Cytoscape:", error);
            skillsDisplayArea.innerHTML = '<p>Ошибка отображения дерева улучшений.</p>';
            // Уничтожаем экземпляр, если он был создан частично
            if (cyInstance) {
                cyInstance.destroy();
                cyInstance = null;
            }
        }
    } // Конец showUpgradeTree

    /**
     * Показывает модальное окно с деталями улучшения.
     * @param {string} itemId - ID родительского элемента.
     * @param {string} nodeId - ID узла улучшения.
     * @param {'locked'|'available'|'purchased'|'purchased-max'} nodeState - Состояние узла.
     * @param {number} currentLevel - Текущий купленный уровень узла.
     */
    function showUpgradeDetailsModal(itemId, nodeId, nodeState, currentLevel) {
        if (!upgradeDetailsModal || !upgradeDetailsTitle || !upgradeDetailsBody || !upgradeDetailsFooter) {
            console.error("Не найдены элементы модального окна деталей улучшения!");
            return;
        }

        if (audioManager) audioManager.playSound('ui_click');

        // Вызываем функцию для заполнения контента
        showUpgradeDetailsModalContent(itemId, nodeId, nodeState, currentLevel);

        // Показываем модальное окно
        upgradeDetailsModal.classList.remove('hidden');
        upgradeDetailsModal.classList.add('visible')

    } // Конец showUpgradeDetailsModal

    /**
     * Скрывает модальное окно деталей улучшения.
     */
    function hideUpgradeDetailsModal() {
        // Не проигрываем звук здесь, т.к. он проигрывается при клике на кнопку закрытия
        if (upgradeDetailsModal) {
            upgradeDetailsModal.classList.remove('visible');
            upgradeDetailsModal.classList.add('hidden');
        }
    }


    /**
     * Рассчитывает суммарный бонус от узла улучшения для заданного уровня.
     * @param {object} nodeData - Данные узла улучшения из UPGRADE_TREES.
     * @param {number} targetLevel - Целевой уровень (1, 2, 3...).
     * @param {number} initialBaseValue - Изначальное базовое значение характеристики (из baseConfig).
     * @returns {number} - Суммарный бонус (плоский или рассчитанный процент).
     */
    function calculateUpgradeBonus(nodeData, targetLevel, initialBaseValue) {
        if (!nodeData || targetLevel <= 0) {
            return 0;
        }
        if (nodeData.type !== 'stat_boost') { // Пока считаем только для stat_boost
            return 0; // Для способностей бонус к стату = 0
        }

        let bonusPerLevel = nodeData.value || 0;
        let totalBonus = 0;

        // TODO: Реализовать нелинейный рост бонуса, если нужно.
        // Пока считаем линейно: bonusPerLevel * targetLevel
        let totalLevelMultiplier = targetLevel;

        if (nodeData.valueType === 'percent') {
            // Процент считаем от ИЗНАЧАЛЬНОГО базового значения
            totalBonus = (initialBaseValue || 0) * (bonusPerLevel * totalLevelMultiplier);
        } else { // flat
            totalBonus = bonusPerLevel * totalLevelMultiplier;
        }
        return totalBonus;
    }


    /**
     * Обрабатывает покупку/улучшение узла.
     * @param {string} itemId - ID родительского элемента ('base', 'tower_standard', ...).
     * @param {string} nodeId - ID узла улучшения.
     * @param {number} targetLevel - Уровень, который нужно купить/достичь (начинается с 1).
     */
    async function purchaseUpgrade(itemId, nodeId, targetLevel) {
        console.log(`Покупка/улучшение: ${itemId} -> ${nodeId} до уровня ${targetLevel}`);
        if (audioManager) audioManager.playSound('tower_placed'); // Временный звук

        const treeData = window.UPGRADE_TREES[itemId];
        const nodeData = treeData?.nodes.find(n => n.id === nodeId);
        if (!nodeData) {
            console.error(`Purchase failed: Node data not found for ${itemId} -> ${nodeId}`);
            alert("Ошибка: Не найдены данные улучшения.");
            return;
        }

        // --- VVV Расчет стоимости (пока простая, можно усложнить) VVV ---
        // Стоимость может увеличиваться с уровнем, например: cost * targetLevel или cost * Math.pow(1.5, targetLevel - 1)
        // Пока оставляем базовую стоимость из nodeData.cost для простоты
        const cost = nodeData.cost

        const playerCoins = playerData?.coins || 0;
        const currentLevel = playerData?.upgrades?.[itemId]?.[nodeId] || 0;
        const maxLevel = nodeData.maxLevel || 1;

        // --- Проверки перед покупкой ---
        if (targetLevel <= currentLevel) {
            console.warn(`Purchase failed: Target level ${targetLevel} is not higher than current ${currentLevel}.`);
            return; // Уже куплен этот или более высокий уровень
        }
        if (targetLevel > maxLevel) {
            console.warn(`Purchase failed: Target level ${targetLevel} exceeds max level ${maxLevel}.`);
            return; // Нельзя купить выше максимума
        }
        if (playerCoins < cost) {
            console.log(`Purchase failed: Not enough coins. Need ${cost}, have ${playerCoins}.`);
            alert("Недостаточно монет!");
            return;
        }
        // Проверка зависимостей (на всякий случай)
        const areReqsMet = nodeData.requires?.every(reqId => (playerData?.upgrades?.[itemId]?.[reqId] || 0) >= 1) ?? true;
        if (!areReqsMet) {
            console.error(`Purchase failed: Requirements not met for ${nodeId}.`);
            alert("Ошибка: Не выполнены требования для этого улучшения!");
            return;
        }

        // --- Выполняем покупку ---
        playerData.coins = playerCoins - cost; // Списываем монеты

        // Обновляем данные о купленных улучшениях
        if (!playerData.upgrades) playerData.upgrades = {};
        if (!playerData.upgrades[itemId]) playerData.upgrades[itemId] = {};
        playerData.upgrades[itemId][nodeId] = targetLevel; // Записываем НОВЫЙ достигнутый уровень

        console.log(`Улучшение ${itemId} -> ${nodeId} куплено/улучшено до уровня ${targetLevel}.`);
        console.log(`Осталось монет: ${playerData.coins}`);

        // Закрываем модальное окно
        //hideUpgradeDetailsModal();

        // --- VVV Обновляем СОДЕРЖИМОЕ модального окна ПОСЛЕ покупки VVV ---
        // Нам нужно снова определить состояние узла ПОСЛЕ покупки
        const newPurchasedLevel = playerData.upgrades[itemId][nodeId];
        const newIsMaxLevel = newPurchasedLevel >= maxLevel;
        // Перепроверяем зависимости дочерних (на всякий случай, хотя они должны были быть выполнены)
        const newAreReqsMet = nodeData.requires?.every(reqId => (playerData?.upgrades?.[itemId]?.[reqId] || 0) >= 1) ?? true;
        let newNodeState = 'locked'; // Пересчитываем состояние
        if (newAreReqsMet) {
            newNodeState = newIsMaxLevel ? 'purchased-max' : 'purchased';
        }
        // Перерисовываем содержимое модального окна с новым состоянием
        showUpgradeDetailsModalContent(itemId, nodeId, newNodeState, newPurchasedLevel);

        // --- Обновляем граф Cytoscape ---
        if (cyInstance) {
            try { // Добавим try-catch для безопасности работы с графом
                const nodeElement = cyInstance.getElementById(nodeId);
                if (nodeElement && nodeElement.length > 0) { // Cytoscape возвращает коллекцию
                    const isMax = targetLevel >= maxLevel;
                    const newState = isMax ? 'purchased-max' : 'purchased';

                    // Обновляем данные и состояние узла
                    nodeElement.data('level', targetLevel);
                    nodeElement.data('state', newState);
                    console.log(`Граф обновлен: Узел ${nodeId} state=${newState}, level=${targetLevel}`);

                    // Обновляем состояние зависимых узлов (детей этого узла)
                    nodeElement.outgoers('node').forEach(childNode => {
                        const childData = childNode.data('fullData');
                        const childId = childNode.id();
                        const childCurrentLevel = playerData.upgrades[itemId]?.[childId] || 0;
                        const childMaxLevel = childData?.maxLevel || 1;

                        // Если дочерний узел еще не на макс уровне и был заблокирован
                        if (childCurrentLevel < childMaxLevel && childNode.data('state') === 'locked') {
                            // Перепроверяем ВСЕ его зависимости
                            const childReqsMet = childData?.requires?.every(reqId => (playerData.upgrades[itemId]?.[reqId] || 0) >= 1) ?? true;
                            if (childReqsMet) {
                                childNode.data('state', 'available'); // Делаем доступным
                                console.log(`Граф обновлен: Узел ${childId} стал доступен.`);
                            }
                        }
                    });
                } else {
                    console.warn(`Узел ${nodeId} не найден в графе для обновления.`);
                }
            } catch(graphError) {
                console.error("Ошибка при обновлении графа Cytoscape:", graphError);
            }
        } else {
            console.warn("Экземпляр Cytoscape не найден, граф не обновлен.");
        }

        // --- Сохраняем ВСЕ данные игрока ---
        try {
            await window.savePlayerProgress(null, null, true); // Принудительное сохранение
            console.log("Данные (включая улучшения и монеты) сохранены.");
        } catch (error) {
            console.error("Ошибка сохранения после покупки:", error);
            alert("Ошибка сохранения прогресса улучшения!");
            // TODO: Возможно, стоит откатить покупку локально?
            // playerData.coins = playerCoins; // Вернуть монеты
            // playerData.upgrades[itemId][nodeId] = currentLevel; // Вернуть уровень
            // И перерисовать граф/модалку... пока не будем усложнять.
        }

        // Обновляем отображение монет в UI
        updateCoinsDisplay();

    } // Конец purchaseUpgrade

    /**
     * Обновляет ТОЛЬКО СОДЕРЖИМОЕ модального окна деталей улучшения.
     * Вызывается из showUpgradeDetailsModal и после purchaseUpgrade.
     * @param {string} itemId - ID родительского элемента ('base', 'tower_standard', ...).
     * @param {string} nodeId - ID узла улучшения.
     * @param {'locked'|'available'|'purchased'|'purchased-max'} nodeState - Состояние узла.
     * @param {number} currentLevel - Текущий КУПЛЕННЫЙ уровень узла (0, если не куплен).
     */
    function showUpgradeDetailsModalContent(itemId, nodeId, nodeState, currentLevel) {
        // Проверяем наличие DOM-элементов окна
        if (!upgradeDetailsTitle || !upgradeDetailsBody || !upgradeDetailsFooter) {
            console.error("Элементы модального окна не найдены для обновления контента!");
            return;
        }
        // Находим данные для дерева и конкретного узла
        const treeData = window.UPGRADE_TREES[itemId];
        const nodeData = treeData?.nodes.find(n => n.id === nodeId);

        // Проверяем, найдены ли данные узла
        if (!nodeData) {
            console.error(`showUpgradeDetailsModalContent: Не найдены данные для узла ${nodeId} у элемента ${itemId}`);
            upgradeDetailsTitle.textContent = "Ошибка";
            upgradeDetailsBody.innerHTML = "<p>Не удалось загрузить детали улучшения.</p>";
            upgradeDetailsFooter.innerHTML = ''; // Очищаем футер
            return;
        }

        // Определяем параметры для расчета и отображения
        const maxLevel = nodeData.maxLevel || 1;
        const nextLevel = currentLevel + 1; // Следующий уровень для покупки/улучшения
        const cost = nodeData.cost; // TODO: Сделать стоимость зависимой от уровня, если нужно
        const playerCoins = playerData?.coins || 0; // Получаем АКТУАЛЬНЫЕ монеты
        const canAfford = playerCoins >= cost;

        // --- Заполняем заголовок и основное тело ---
        upgradeDetailsTitle.textContent = nodeData.name; // Название улучшения
        let bodyHTML = `<p>${nodeData.description || 'Нет описания.'}</p>`; // Описание

        // --- Расчет и отображение изменения значения (для stat_boost) ---
        if (nodeData.type === 'stat_boost') {
            const statKey = nodeData.stat;
            let initialBaseValue = 0; // Изначальное значение Ур.1
            // Определяем базу для расчета процента
            if (itemId === 'base') {
                if (statKey === 'maxHealth') initialBaseValue = 20;
                // Добавить другие базовые статы базы
            } else {
                const towerBaseConfig = window.TOWER_TYPES[itemId];
                initialBaseValue = towerBaseConfig?.[statKey] || 0;
            }

            // Рассчитываем бонус и значение для ТЕКУЩЕГО уровня
            const currentBonus = calculateUpgradeBonus(nodeData, currentLevel, initialBaseValue);
            const valueBefore = initialBaseValue + currentBonus;

            // Рассчитываем бонус и значение для СЛЕДУЮЩЕГО возможного уровня
            // (даже если он еще не куплен или уже максимальный, чтобы показать конечный результат)
            const targetCalcLevel = Math.min(nextLevel, maxLevel); // Уровень, до которого улучшаем/покупаем, или макс.
            const nextBonus = calculateUpgradeBonus(nodeData, targetCalcLevel, initialBaseValue);
            const valueAfter = initialBaseValue + nextBonus;

            // Форматируем
            let formattedBefore = valueBefore.toFixed(nodeData.valueType === 'percent' || nodeData.valueType === 'percent_of_base' ? 1 : 0);
            let formattedAfter = valueAfter.toFixed(nodeData.valueType === 'percent' || nodeData.valueType === 'percent_of_base' ? 1 : 0);
            let unit = '';
            if (nodeData.valueType === 'percent' || nodeData.valueType === 'percent_of_base') unit = '%';
            else if (statKey === 'slowDuration') unit = 'с';
            else if (statKey === 'resourceRate') unit = '/с';
            else if (statKey === 'maxHealth') unit = ' HP';


            // Добавляем строку с изменением, если оно есть
            if (formattedBefore !== formattedAfter || nodeState === 'available') { // Показываем даже если не меняется, но можно купить
                bodyHTML += `<p><strong>Эффект:</strong> ${formattedBefore}${unit} ${nodeState !== 'purchased-max' ? ('→ ' + formattedAfter + unit) : '(Макс.)'}</p>`;
            } else if (nodeState === 'purchased-max') {
                bodyHTML += `<p><strong>Эффект:</strong> ${formattedAfter}${unit} (Макс.)</p>`;
            }
        } else if (nodeData.type === 'new_ability' || nodeData.type === 'passive_bonus' || nodeData.type === 'upgrade_ability' || nodeData.type === 'multi_stat_boost') {
            // Для способностей просто показываем displayValue
            bodyHTML += `<p><strong>Эффект:</strong> ${nodeData.displayValue || 'Активирует способность'}</p>`;
        }

        // --- Отображение состояния, уровня и стоимости ---
        bodyHTML += '<hr style="border-color: rgba(255,255,255,0.1); margin: 10px 0;">'; // Разделитель

        if (nodeState === 'locked') {
            bodyHTML += `<p class="level-info">Состояние: <span style="color:#f77;">Заблокировано</span></p>`;
            if (nodeData.requires && nodeData.requires.length > 0) {
                bodyHTML += `<p class="requirements">Требуется: ${
                    nodeData.requires.map(reqId => treeData.nodes.find(n => n.id === reqId)?.name || reqId).join(', ')
                }</p>`;
            }
        } else if (nodeState === 'purchased-max') {
            bodyHTML += `<p class="level-info">Уровень: <span style="color:#7f7;">${romanize(currentLevel)} / ${romanize(maxLevel)} (Макс.)</span></p>`;
        } else { // available или purchased
            const targetLevelRoman = romanize(nodeState === 'available' ? 1 : nextLevel);
            const maxLevelRoman = romanize(maxLevel);
            bodyHTML += `<p class="level-info">Уровень: ${romanize(currentLevel)} ${nodeState !== 'available' ? ('→ ' + targetLevelRoman) : ('(Можно купить I)')} / ${maxLevelRoman}</p>`;
            bodyHTML += `<p><strong>Стоимость ${nodeState === 'available' ? 'покупки' : 'улучшения'}:</strong> <span class="cost-info">${cost} 💰</span></p>`;
            bodyHTML += `<p>Ваши монеты: ${playerCoins} 💰</p>`;
            if (!canAfford) {
                bodyHTML += `<p style="color: #f88;">(Недостаточно монет)</p>`;
            }
        }

        upgradeDetailsBody.innerHTML = bodyHTML; // Вставляем собранный HTML

        // --- Добавляем кнопку действия или текст в футер ---
        upgradeDetailsFooter.innerHTML = ''; // Очищаем футер

        if (nodeState === 'available' || nodeState === 'purchased') {
            const actionButton = document.createElement('button');
            actionButton.classList.add('upgrade-action-button');
            actionButton.disabled = !canAfford; // Обновляем состояние disabled

            if (nodeState === 'available') {
                actionButton.textContent = 'Купить (I)';
                actionButton.classList.add('buy');
                actionButton.onclick = () => purchaseUpgrade(itemId, nodeId, 1); // Покупаем первый уровень
            } else { // purchased (и не max)
                actionButton.textContent = `Улучшить (${romanize(nextLevel)})`;
                actionButton.classList.add('upgrade');
                actionButton.onclick = () => purchaseUpgrade(itemId, nodeId, nextLevel); // Улучшаем до следующего
            }
            upgradeDetailsFooter.appendChild(actionButton);
        } else if (nodeState === 'purchased-max') {
            upgradeDetailsFooter.innerHTML = '<p style="color: #7b7; font-weight: bold;">Достигнут максимальный уровень</p>';
        } else { // locked
            upgradeDetailsFooter.innerHTML = '<p style="color: #aaa;">Улучшение недоступно</p>';
        }
    } // Конец showUpgradeDetailsModalContent

    /** Обновляет отображение монет во всех местах UI */
    function updateCoinsDisplay() {
        const coins = playerData?.coins || 0;
        const menuCoins = document.getElementById('coins-value');
        const shopCoins = document.getElementById('shop-coins-value');
        if (menuCoins) menuCoins.textContent = coins;
        if (shopCoins) shopCoins.textContent = coins;
    }

    /**
     * Показывает детали улучшения (пока через alert).
     * @param {string} itemId - ID родительского элемента (башня, база...).
     * @param {string} nodeId - ID конкретного узла улучшения.
     * @param {'locked'|'available'|'purchased'|'purchased-max'} nodeState - Текущее состояние узла.
     * @param {number} currentLevel - Текущий купленный уровень узла.
     */
    function showUpgradeDetails(itemId, nodeId, nodeState, currentLevel) {
        if (audioManager) audioManager.playSound('ui_click'); // Звук при клике на узел

        const treeData = window.UPGRADE_TREES[itemId];
        const nodeData = treeData?.nodes.find(n => n.id === nodeId);

        if (!nodeData) {
            console.error(`showUpgradeDetails: Не найдены данные для узла ${nodeId} у элемента ${itemId}`);
            alert("Ошибка: Не удалось загрузить детали улучшения.");
            return;
        }

        const maxLevel = nodeData.maxLevel || 1;
        const nextLevel = currentLevel + 1;
        const cost = nodeData.cost; // TODO: Возможно, стоимость должна зависеть от уровня
        const playerCoins = playerData?.coins || 0;
        const canAfford = playerCoins >= cost;

        let detailsMessage = `--- ${nodeData.name} ---\n`;
        detailsMessage += `${nodeData.description}\n\n`;

        if (nodeState === 'locked') {
            detailsMessage += "Состояние: Заблокировано\n";
            // Показываем, что требуется
            if (nodeData.requires && nodeData.requires.length > 0) {
                detailsMessage += "Требуется: ";
                detailsMessage += nodeData.requires.map(reqId => {
                    const reqNode = treeData.nodes.find(n => n.id === reqId);
                    return reqNode?.name || reqId;
                }).join(', ');
                detailsMessage += "\n";
            }
        } else if (nodeState === 'purchased-max') {
            detailsMessage += `Уровень: ${romanize(currentLevel)} / ${romanize(maxLevel)} (Макс.)\n`;
            detailsMessage += `Эффект: ${nodeData.displayValue} (x${currentLevel})\n`; // Примерный показ суммарного эффекта
        } else if (nodeState === 'purchased') {
            detailsMessage += `Уровень: ${romanize(currentLevel)} => ${romanize(nextLevel)} / ${romanize(maxLevel)}\n`;
            detailsMessage += `Следующий эффект: ${nodeData.displayValue}\n`; // Показываем эффект след. уровня
            detailsMessage += `Стоимость улучшения: ${cost} 💰\n`;
            detailsMessage += `Ваши монеты: ${playerCoins} 💰\n`;
            if (canAfford) {
                // Здесь должна быть кнопка "Улучшить"
                detailsMessage += "\n[Можно улучшить (Кнопка 'Улучшить' появится здесь)]";
                // TODO: Реализовать purchaseUpgrade(itemId, nodeId, nextLevel)
            } else {
                detailsMessage += "\n(Недостаточно монет)";
            }
        } else { // available
            detailsMessage += `Уровень: 0 => I / ${romanize(maxLevel)}\n`;
            detailsMessage += `Эффект: ${nodeData.displayValue}\n`;
            detailsMessage += `Стоимость покупки: ${cost} 💰\n`;
            detailsMessage += `Ваши монеты: ${playerCoins} 💰\n`;
            if (canAfford) {
                // Здесь должна быть кнопка "Купить"
                detailsMessage += "\n[Можно купить (Кнопка 'Купить' появится здесь)]";
                // TODO: Реализовать purchaseUpgrade(itemId, nodeId, 1)
            } else {
                detailsMessage += "\n(Недостаточно монет)";
            }
        }

        // Пока используем alert для простоты
        alert(detailsMessage);

        // TODO: Заменить alert на создание модального окна или всплывающей панели
        // const detailsPopup = createDetailsPopup(itemId, nodeId, nodeState, currentLevel);
        // document.body.appendChild(detailsPopup);

    } // Конец showUpgradeDetails

    /** Загружает исходный код шейдера */
    async function fetchShaderSource ( sourcePath ) {
        const response = await fetch(sourcePath);
        if ( !response.ok ) throw new Error(`Ошибка загрузки шейдера: ${sourcePath} - ${response.statusText}`);
        return await response.text();
    }

    /** Загружает изображение */
    function loadImage ( url ) {
        return new Promise(( resolve , reject ) => {
            const image = new Image();
            image.onload = () => {
                console.log(`Изображение загружено: ${url}`);
                resolve(image);
            };
            image.onerror = ( err ) => {
                console.error(`Ошибка загрузки изображения: ${url}` , err);
                reject(new Error(`Ошибка загрузки изображения: ${url}`));
            };
            image.src = url;
        });
    }

    let mouseSpriteSheetTexture = null; // <--- Добавили переменную для текстуры мыши

    /** Загружает текстуру WebGL */
    function loadTexture ( gl , url ) {
        return new Promise(( resolve , reject ) => {
            if ( !gl ) return reject(new Error("Нет WebGL контекста для loadTexture"));
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D , texture);
            const pixel = new Uint8Array([ 0 , 0 , 255 , 255 ]); // Синий пока грузится
            gl.texImage2D(gl.TEXTURE_2D , 0 , gl.RGBA , 1 , 1 , 0 , gl.RGBA , gl.UNSIGNED_BYTE , pixel);

            const image = new Image();
            image.onload = function () {
                try {
                    gl.bindTexture(gl.TEXTURE_2D , texture);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL , false);
                    gl.texImage2D(gl.TEXTURE_2D , 0 , gl.RGBA , gl.RGBA , gl.UNSIGNED_BYTE , image);
                    if ( isPowerOf2(image.width) && isPowerOf2(image.height) ) {
                        gl.generateMipmap(gl.TEXTURE_2D);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MIN_FILTER , gl.LINEAR_MIPMAP_LINEAR);
                    } else {
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_WRAP_S , gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_WRAP_T , gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MIN_FILTER , gl.LINEAR);
                    }
                    gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MAG_FILTER , gl.LINEAR);
                    console.log(`Текстура загружена: ${url}`);
                    resolve(texture);
                } catch ( glError ) {
                    console.error(`WebGL ошибка обработки текстуры ${url}:` , glError);
                    reject(glError);
                }
            };
            image.onerror = ( err ) => {
                console.error(`Ошибка загрузки изображения текстуры: ${url}` , err);
                reject(new Error(`Ошибка загрузки изображения текстуры: ${url}`));
            };
            image.src = url;
        });
    }

    /** Проверка на степень двойки */
    function isPowerOf2 ( value ) {
        return ( value & ( value - 1 ) ) === 0;
    }

    /** Компилирует шейдер */
    function compileShader ( gl , type , source , sourcePath = 'unknown' ) {
        if ( !gl ) return null;
        const shader = gl.createShader(type);
        gl.shaderSource(shader , source);
        gl.compileShader(shader);
        if ( !gl.getShaderParameter(shader , gl.COMPILE_STATUS) ) {
            const errorMsg = `Ошибка компиляции шейдера (${sourcePath}): ${gl.getShaderInfoLog(shader)}`;
            console.error(errorMsg);
            alert(errorMsg);
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    /** Инициализирует шейдерную программу */
    async function initShaderProgram ( gl , vsPath , fsPath ) {
        if ( !gl ) return null;
        console.log(`Загрузка шейдера: ${vsPath} + ${fsPath}`);
        let vsSource , fsSource;
        try {
            [ vsSource , fsSource ] = await Promise.all([ fetchShaderSource(vsPath) , fetchShaderSource(fsPath) ]);
        } catch ( error ) {
            console.error("Ошибка загрузки исходников шейдера:" , error);
            return null;
        }

        const vertexShader = compileShader(gl , gl.VERTEX_SHADER , vsSource , vsPath);
        const fragmentShader = compileShader(gl , gl.FRAGMENT_SHADER , fsSource , fsPath);
        if ( !vertexShader || !fragmentShader ) return null;

        const shaderProgram = gl.createProgram();
        gl.attachShader(shaderProgram , vertexShader);
        gl.attachShader(shaderProgram , fragmentShader);
        console.log(`Линковка программы для: ${vsPath} + ${fsPath}`);
        gl.linkProgram(shaderProgram);

        if ( !gl.getProgramParameter(shaderProgram , gl.LINK_STATUS) ) {
            const errorMsg = `Не удалось инициализировать шейдерную программу: ${gl.getProgramInfoLog(shaderProgram)}`;
            console.error(`ОШИБКА ЛИНКОВКИ для ${vsPath} + ${fsPath}: ${errorMsg}`);
            alert(`Ошибка линковки шейдера (${vsPath.split('/').pop()}/${fsPath.split('/').pop()}): ${errorMsg}`);
            return null;
        }
        console.log(`Шейдерная программа слинкована (${vsPath} + ${fsPath})`);
        return shaderProgram;
    }

    // --- Функции управления UI ---

        /**
     * Показывает экран победы, отображает звезды и заработанные монеты.
     * @param {number} [coinsEarned=0] - Количество монет, заработанных за этот уровень.
     */
        function showWinScreen (coinsEarned = 0) { // <-- Добавлен параметр
            console.log(`--- Показ экрана победы (Награда: ${coinsEarned}) ---`);
            const winScreenContainer = document.getElementById('win-screen');
            const starsContainer = document.getElementById('win-screen-stars');
            const rewardElement = document.getElementById('win-screen-reward'); // <-- Находим элемент награды
    
            // Проверяем наличие основных элементов
            if ( !winScreenContainer ) {
                console.error("Элемент #win-screen не найден!");
                showMainMenu(); // Возвращаемся в меню, если экран победы не найден
                return;
            }
    
            // --- Логика кнопки "Следующий уровень" ---
            const winNextLevelButton = document.getElementById('win-next-level-button');
            if ( winNextLevelButton ) {
                console.log("Проверка кнопки 'Следующий уровень'. Текущий уровень:" , window.currentLevelPath);
                const currentLevelIndex = window.availableLevels.findIndex(l => l.path === window.currentLevelPath);
                console.log("Индекс текущего уровня:" , currentLevelIndex);
                if ( currentLevelIndex === - 1 ) {
                    console.error("Не удалось найти текущий уровень в списке availableLevels!");
                    winNextLevelButton.disabled = true;
                    winNextLevelButton.classList.add('hidden');
                } else {
                    const nextLevelIndex = currentLevelIndex + 1;
                    console.log("Индекс следующего уровня:" , nextLevelIndex , "Всего уровней:" , window.availableLevels.length);
                    if ( nextLevelIndex >= 0 && nextLevelIndex < window.availableLevels.length ) {
                        const nextLevelPath = window.availableLevels[ nextLevelIndex ].path;
                        console.log("Следующий уровень существует:" , nextLevelPath);
                        console.log("Кнопка 'Следующий' должна быть доступна.");
                        winNextLevelButton.disabled = false;
                        winNextLevelButton.classList.remove('hidden');
                    } else {
                        console.log("Это был последний уровень. Кнопка 'Следующий' скрыта.");
                        winNextLevelButton.disabled = true;
                        winNextLevelButton.classList.add('hidden');
                    }
                }
            } else {
                console.error("Кнопка #win-next-level-button не найдена в DOM!");
            }
    
            // --- VVV Логика отображения звезд VVV ---
            if ( starsContainer ) {
                let starsEarned = 0; // По умолчанию 0 звезд
                const currentLevelPath = window.currentLevelPath; // Путь к текущему уровню
                const progress = playerData?.progress; // Данные прогресса
    
                // Пытаемся получить результат для текущего уровня
                if ( currentLevelPath && progress && progress[ currentLevelPath ] ) {
                    starsEarned = progress[ currentLevelPath ].stars || 0; // Берем звезды или 0
                    console.log(`Звезды для уровня ${currentLevelPath}: ${starsEarned}`);
                } else {
                    console.warn(`Не удалось получить данные о звездах для уровня: ${currentLevelPath}. Отображаем 0 звезд.`);
                }
    
                // Генерируем HTML для звезд
                let starsHTML = '';
                const maxStars = window.MAX_STARS || 3; // Используем глобальную константу или 3 по умолчанию
                for ( let i = 0 ; i < maxStars ; i ++ ) {
                    // Добавляем класс 'filled', если звезда заработана
                    const starClass = ( i < starsEarned ) ? 'star filled' : 'star';
                    // Добавляем символ звезды (можно использовать ★ и ☆ или иконки)
                    const starSymbol = ( i < starsEarned ) ? '★' : '☆';
                    starsHTML += `<span class="${starClass}">${starSymbol}</span>`;
                }
    
                // Вставляем сгенерированный HTML в контейнер
                starsContainer.innerHTML = starsHTML;
    
            } else {
                console.error("Элемент #win-screen-stars для отображения звезд не найден!");
            }
            // --- ^^^ КОНЕЦ Логики отображения звезд ^^^ ---
    
            // --- VVV Логика отображения НАГРАДЫ VVV ---
            if (rewardElement) {
                rewardElement.textContent = `💰 ${coinsEarned}`; // Используем переданное значение
            } else {
                console.error("Элемент #win-screen-reward для отображения награды не найден!");
            }
            // --- ^^^ КОНЕЦ Логики отображения награды ^^^ ---
    
            // Показываем сам оверлей победы
            showScreenOrOverlay(winScreenContainer); // Используем переменную, которую проверили
            console.log("Показан экран победы (оверлей).");
    
            console.log("--- Конец показа экрана победы ---");
        } // Конец функции showWinScreen

    /** Показывает экран поражения */
    function showLoseScreen () {
        if ( loseScreen ) {
            if ( loseReviveButton ) loseReviveButton.disabled = true; // Кнопка "Возродиться" пока всегда выключена
            showScreenOrOverlay(loseScreen);
            console.log("Показан экран поражения.");
        } else {
            console.error("Элемент #lose-screen не найден!");
            showMainMenu();
        }
    }

    /** Показывает указанный экран ИЛИ оверлей, скрывая остальные ЭКРАНЫ и ОВЕРЛЕИ */
    function showScreenOrOverlay ( elementToShow ) {
        // Скрываем все главные экраны и меню (mainMenuScreen только)
        [ mainMenuScreen ].forEach(screen => { // Убрали levelSelectScreen отсюда
            if ( screen ) {
                screen.classList.remove('visible');
                screen.classList.add('hidden');
            }
        });

        const isGameEndOverlay = elementToShow === winScreen || elementToShow === loseScreen;
        // Скрываем игровой контейнер, если показывается не игра и не оверлеи конца игры/настроек/выбора уровня/паузы
        if ( gameContainer && elementToShow !== gameContainer && !isGameEndOverlay && elementToShow !== settingsOverlay && elementToShow !== levelSelectOverlay && elementToShow !== inGamePauseMenu ) { // Добавили levelSelectOverlay в проверку
            gameContainer.classList.add('hidden');
            gameContainer.classList.remove('visible');
            if ( towerSelectionPanel ) towerSelectionPanel.classList.add('hidden'); // Скрываем панель башен при выходе из игры
        }

        // Скрываем оверлей ВЫБОРА УРОВНЯ, если показывается что-то другое
        if ( levelSelectOverlay && elementToShow !== levelSelectOverlay ) {
            levelSelectOverlay.classList.remove('visible');
            levelSelectOverlay.classList.add('hidden');
        }

        // Скрываем оверлей НАСТРОЕК, если показывается что-то другое
        if ( settingsOverlay && elementToShow !== settingsOverlay ) {
            settingsOverlay.classList.remove('visible');
            settingsOverlay.classList.add('hidden');
        }
        // Скрываем меню ПАУЗЫ, если показывается что-то другое (кроме настроек или выбора уровня?)
        // Пока скрываем всегда, если показывается не оно само, не настройки и не выбор уровня
        if ( inGamePauseMenu && elementToShow !== inGamePauseMenu && elementToShow !== settingsOverlay && elementToShow !== levelSelectOverlay ) {
            inGamePauseMenu.classList.remove('visible');
            inGamePauseMenu.classList.add('hidden');
        }
        // Скрываем оверлеи КОНЦА ИГРЫ, если показывается что-то другое
        if ( winScreen && elementToShow !== winScreen ) {
            winScreen.classList.remove('visible');
            winScreen.classList.add('hidden');
        }
        if ( loseScreen && elementToShow !== loseScreen ) {
            loseScreen.classList.remove('visible');
            loseScreen.classList.add('hidden');
        }

        // Показываем нужный элемент (экран или оверлей)
        if ( elementToShow ) {
            elementToShow.classList.remove('hidden');
            elementToShow.classList.add('visible');
            console.log(`Показ элемента: #${elementToShow.id}`);
        } else {
            // Если elementToShow === null, показываем игру (gameContainer)
            if ( gameContainer && !gameContainer.classList.contains('visible') ) {
                gameContainer.classList.remove('hidden');
                gameContainer.classList.add('visible');
                console.log(`Показ элемента: #${gameContainer.id}`);
                if ( towerSelectionPanel ) towerSelectionPanel.classList.remove('hidden'); // Показываем панель башен при показе игры
                resizeCanvas(); // Адаптировать размер при показе игры
            } else if ( gameContainer ) {
                console.log("Скрытие всех экранов/оверлеев, игра уже видна.");
                if ( towerSelectionPanel ) towerSelectionPanel.classList.remove('hidden'); // Убедимся, что панель башен видна
            } else {
                console.log("Скрытие всех экранов/оверлеев (игра не найдена).");
            }
        }
    }


    /** Показывает внутриигровое меню паузы */
    function showInGamePauseMenu () {
        if ( inGamePauseMenu ) {
            inGamePauseMenu.classList.remove('hidden');
            inGamePauseMenu.classList.add('visible');
            console.log("Показано меню паузы в игре.");
        }
    }

    window.showInGamePauseMenu = showInGamePauseMenu;

    /** Скрывает внутриигровое меню паузы */
    function hideInGamePauseMenu () {
        if ( inGamePauseMenu ) {
            inGamePauseMenu.classList.remove('visible');
            inGamePauseMenu.classList.add('hidden');
            console.log("Скрыто меню паузы в игре.");
        }
    }

    window.hideInGamePauseMenu = hideInGamePauseMenu;

    /**
     * Определяет текущее время суток, выбирает вариант фона (с шансами)
     * и применяет соответствующий CSS-класс к главному меню. (Версия с логами)
     */
    function updateMainMenuBackground () {
        console.log("--- updateMainMenuBackground: Старт ---"); // Лог начала работы функции
        const mainMenuElement = document.getElementById('main-menu');
        if ( !mainMenuElement ) {
            console.error("updateMainMenuBackground: Элемент #main-menu НЕ НАЙДЕН!"); // Используем error для важности
            return;
        }

        // --- Получение текущего часа ---
        const dateNow = new Date(); // Создаем объект Date один раз
        const currentHour = dateNow.getHours();
        console.log(`updateMainMenuBackground: Текущий час: ${currentHour}`); // Лог текущего часа

        let finalBgClass = ''; // Итоговый CSS-класс для фона

        // --- Определение шанса на особое небо (20%) ---
        const randomValue = Math.random(); // Получаем случайное число 0..1
        const showSpecialSky = randomValue < 0.20; // Сравниваем с порогом 0.20
        console.log(`updateMainMenuBackground: Math.random() = ${randomValue.toFixed(4)}, Порог для особого неба = 0.20, Показываем особое небо? ${showSpecialSky}`); // Лог шанса

        if ( showSpecialSky ) {
            // Показываем особое фиолетовое небо
            finalBgClass = 'bg-special-purple';
            console.log(`updateMainMenuBackground: ВЫБРАНО ОСОБОЕ НЕБО (класс: ${finalBgClass})`);
        } else {
            // --- Определение времени суток и выбор варианта (если не особое небо) ---
            console.log("updateMainMenuBackground: Определяем стандартное время суток...");
            let possibleClasses = []; // Массив возможных классов для текущего времени

            // Условия для определения времени суток
            if ( currentHour >= 21 || currentHour < 5 ) {         // Ночь (21:00 - 04:59)
                possibleClasses = [ 'bg-night' ];
                console.log(`updateMainMenuBackground: Время определено как НОЧЬ.`);
            } else if ( currentHour >= 5 && currentHour < 7 ) {   // Рассвет (05:00 - 06:59)
                possibleClasses = [ 'bg-sunrise-1' , 'bg-sunrise-2' ];
                console.log(`updateMainMenuBackground: Время определено как РАССВЕТ.`);
            } else if ( currentHour >= 7 && currentHour < 18 ) {  // День (07:00 - 17:59)
                possibleClasses = [ 'bg-day-1' , 'bg-day-2' ];
                console.log(`updateMainMenuBackground: Время определено как ДЕНЬ.`);
            } else if ( currentHour >= 18 && currentHour < 21 ) { // Вечер/Закат (18:00 - 20:59)
                possibleClasses = [ 'bg-sunset-1' , 'bg-sunset-2' ];
                console.log(`updateMainMenuBackground: Время определено как ЗАКАТ.`);
            } else {
                // Это условие не должно сработать, но на всякий случай
                console.error(`updateMainMenuBackground: НЕИЗВЕСТНЫЙ ЧАС: ${currentHour}! Используем фон по умолчанию.`);
                possibleClasses = [ 'bg-day-1' ]; // Запасной вариант
            }

            console.log(`updateMainMenuBackground: Возможные классы для этого времени: [${possibleClasses.join(', ')}]`);

            // Выбираем случайный класс из возможных
            if ( possibleClasses.length > 0 ) {
                const randomIndex = Math.floor(Math.random() * possibleClasses.length);
                finalBgClass = possibleClasses[ randomIndex ];
                console.log(`updateMainMenuBackground: Случайный индекс = ${randomIndex}, Выбран класс: ${finalBgClass}`);
            } else {
                // Если массив possibleClasses пуст (не должно быть)
                finalBgClass = 'bg-day-1'; // Запасной вариант - день
                console.error(`updateMainMenuBackground: Массив possibleClasses пуст! Установлен фон по умолчанию.`);
            }
        }

        // --- Применение класса к элементу ---
        console.log(`updateMainMenuBackground: Финальный выбранный класс: ${finalBgClass}`);
        // Список ВСЕХ возможных фоновых классов для очистки
        const allBgClasses = [
            'bg-day-1' , 'bg-day-2' ,
            'bg-sunrise-1' , 'bg-sunrise-2' ,
            'bg-sunset-1' , 'bg-sunset-2' ,
            'bg-night' ,
            'bg-special-purple'
        ];

        // Логируем классы ДО очистки
        console.log(`updateMainMenuBackground: Классы #main-menu ДО очистки: [${Array.from(mainMenuElement.classList).join(', ')}]`);

        // Удаляем все предыдущие фоновые классы
        allBgClasses.forEach(cls => {
            if ( mainMenuElement.classList.contains(cls) ) {
                mainMenuElement.classList.remove(cls);
                // console.log(`updateMainMenuBackground: Удален класс ${cls}`); // Можно раскомментировать для подробной отладки
            }
        });

        // Логируем классы ПОСЛЕ очистки
        console.log(`updateMainMenuBackground: Классы #main-menu ПОСЛЕ очистки: [${Array.from(mainMenuElement.classList).join(', ')}]`);

        // Добавляем выбранный класс
        if ( finalBgClass ) {
            mainMenuElement.classList.add(finalBgClass);
            console.log(`updateMainMenuBackground: Добавлен класс ${finalBgClass}`);
        } else {
            console.error(`updateMainMenuBackground: ОШИБКА - Финальный класс фона (${finalBgClass}) пустой, не добавлен!`);
        }

        // Логируем классы ПОСЛЕ добавления нового
        console.log(`updateMainMenuBackground: Итоговые классы #main-menu: [${Array.from(mainMenuElement.classList).join(', ')}]`);
        console.log("--- updateMainMenuBackground: Конец ---");

    } // Конец функции updateMainMenuBackground

       /** Показывает главное меню, обновляет фон и отображает монеты */
       function showMainMenu () {
        // --- VVV Обновленная логика кнопки "Продолжить" VVV ---
        if ( continueGameButton ) {
            // Находим путь уровня для продолжения
            const continuePath = findContinueLevelPath();

            // Проверяем, найден ли путь и существует ли он в списке уровней
            if ( continuePath && window.availableLevels.some(l => l.path === continuePath) ) {
                // Показываем и активируем кнопку "Продолжить"
                continueGameButton.classList.remove('hidden');
                continueGameButton.disabled = false;
                // Устанавливаем текст кнопки с названием уровня
                continueGameButton.textContent = `Продолжить (${getLevelName(continuePath)})`;
                // Сохраним путь в data-атрибут для обработчика клика
                continueGameButton.dataset.continuePath = continuePath;
                console.log(`Main Menu: Continue button points to ${continuePath}`);
            } else {
                // Скрываем и деактивируем кнопку "Продолжить"
                continueGameButton.classList.add('hidden');
                continueGameButton.disabled = true;
                delete continueGameButton.dataset.continuePath; // Очищаем data-атрибут
                console.log("Main Menu: Continue button hidden (no level to continue).");
            }
        }
        // --- ^^^ Конец обновленной логики ^^^ ---

        // --- VVV Отображение монет VVV ---
        const coinsValueElement = document.getElementById('coins-value');
        if (coinsValueElement) {
            coinsValueElement.textContent = playerData?.coins || 0; // Берем из playerData или 0
        } else {
            console.warn("Элемент #coins-value для отображения монет не найден в DOM!");
        }
        // --- ^^^ Конец отображения монет ^^^ ---

        // Скрываем оверлей загрузки, если он виден
        if ( loadingOverlay ) {
            loadingOverlay.classList.add('hidden');
        }

        // --- Вызываем обновление фона меню ---
        updateMainMenuBackground();
        // --- ^^^ ---

        // Показываем само главное меню (и скрываем остальные экраны)
        showScreenOrOverlay(mainMenuScreen);
        console.log("Главное меню показано.");
    } // Конец функции showMainMenu

    /** Показывает оверлей выбора уровня */
    function showLevelSelect () {
        // Проверяем наличие элемента
        if ( !levelSelectOverlay ) {
            console.error("Элемент #level-select-overlay не найден!");
            return;
        }
        // Заполняем сетку уровнями
        populateLevelGrid();
        // Показываем оверлей
        levelSelectOverlay.classList.remove('hidden');
        levelSelectOverlay.classList.add('visible');
        console.log("Показан оверлей выбора уровня.");
        // Больше не вызываем showScreenOrOverlay, так как это оверлей
    }

// Оставляем глобальную ссылку, если она нужна другим модулям
    window.showLevelSelect = showLevelSelect;

    function showSettingsOverlay ( source = 'unknown' ) { // Добавляем параметр source
        loadSettings();
        if ( settingsOverlay ) {
            // --- VVV Логика показа/скрытия кнопки сброса VVV ---
            if ( resetProgressButton ) {
                // Показываем кнопку, только если источник - 'mainMenu'
                const showResetButton = ( source === 'mainMenu' );
                resetProgressButton.classList.toggle('hidden' , !showResetButton);
                console.log(`Settings opened from: ${source}. Reset Progress button visibility: ${showResetButton}`);
            } else {
                console.warn("Кнопка сброса прогресса (reset-progress-button) не найдена!");
            }
            // --- ^^^ ---

            settingsOverlay.classList.remove('hidden');
            settingsOverlay.classList.add('visible');
            console.log("Показан оверлей настроек.");
        }
    }

// --- ^^^ Конец модификации showSettingsOverlay ^^^ ---

// --- VVV Новая функция для сброса прогресса VVV ---
        /**
     * Сбрасывает прогресс уровней (звезды, пройденные уровни), последний запущенный уровень и МОНЕТЫ.
     * Настройки НЕ сбрасываются.
     */
        async function resetLevelProgress () {
            // Запрашиваем подтверждение у пользователя
            if ( !confirm("Вы уверены, что хотите сбросить ВЕСЬ прогресс прохождения уровней и МОНЕТЫ?\n\nЭто действие удалит все заработанные звезды и монеты, заблокирует все уровни, кроме первого. Ваши настройки игры НЕ будут затронуты.\n\nОтменить это действие будет НЕВОЗМОЖНО!") ) {
                console.log("Сброс прогресса отменен пользователем.");
                return; // Пользователь нажал "Отмена"
            }
    
            console.log("Начинаем сброс прогресса уровней и монет...");
            if ( audioManager ) audioManager.playSound('ui_click'); // Звук клика для подтверждения

            // 1. Сбрасываем данные локально в playerData
            playerData.progress = {};         // Очищаем прогресс уровней
            playerData.savedLevel = null;     // Сбрасываем последний уровень
            playerData.coins = 0;             // Сбрасываем монеты
            playerData.upgrades = {};         // <<<=== СБРАСЫВАЕМ УЛУЧШЕНИЯ ===>>>
            playerData.unlockedTowers = ['standard']; // <<<=== СБРАСЫВАЕМ БАШНИ ===>>>
            // playerData.gameSettings НЕ трогаем!
    
            console.log("Локальные данные playerData.progress, playerData.savedLevel и playerData.coins сброшены.");
    
            // 2. Пытаемся сохранить обновленные данные
            let savedTo = '';
            try {
                if ( ysdkInstance ) {
                    console.log("resetLevelProgress: Попытка сохранения сброшенного прогресса через SDK...");
                    const player = await ysdkInstance.getPlayer({ scopes : false });
                    // Получаем текущие данные ИЗ SDK, чтобы не затереть настройки и прочее
                    let sdkData = await player.getData() || {};
                    // Обновляем ТОЛЬКО progress, savedLevel и coins
                    sdkData.progress = playerData.progress;
                    sdkData.savedLevel = playerData.savedLevel;
                    sdkData.coins = playerData.coins;
                    sdkData.upgrades = playerData.upgrades;         // <<<=== Сохраняем сброшенные улучшения ===>>>
                    sdkData.unlockedTowers = playerData.unlockedTowers; // <<<=== Сохраняем сброшенные башни ===>>>
                    // Сохраняем обновленные данные обратно
                    await player.setData(sdkData , true);
                    // Обновляем локальную копию полными данными (на всякий случай)
                    playerData = sdkData;
                    savedTo = 'Yandex SDK';
                    console.log("resetLevelProgress: Сброшенный прогресс и монеты сохранены в Yandex SDK.");
                } else if ( window.localStorage ) {
                    console.log("resetLevelProgress: Сохранение сброшенного прогресса в localStorage (SDK недоступен)...");
                    // Сохраняем именно сброшенные данные
                    localStorage.setItem('gameProgress' , JSON.stringify(playerData.progress)); // {}
                    localStorage.removeItem('savedLevelPath'); // Удаляем ключ
                    localStorage.setItem('playerCoins', '0'); // <-- Сохраняем 0 монет
                    localStorage.setItem('playerUpgrades', JSON.stringify(playerData.upgrades));     // <<<=== Сохраняем пустой объект ===>>>
                    localStorage.setItem('unlockedTowers', JSON.stringify(playerData.unlockedTowers)); // <<<=== Сохраняем ['standard'] ===>>>

                    // localStorage.setItem('gameSettings', ...) НЕ вызываем здесь!
                    savedTo = 'localStorage (SDK unavailable)';
                    console.log(`resetLevelProgress: Сброшенный прогресс и монеты сохранены в ${savedTo}.`);
                } else {
                    console.warn("resetLevelProgress: Не удалось сохранить сброшенный прогресс - SDK и localStorage недоступны.");
                }
            } catch ( error ) {
                console.error("resetLevelProgress: Ошибка при сохранении сброшенного прогресса:" , error);
                // Fallback на localStorage при ошибке SDK
                if ( window.localStorage ) {
                    try {
                        console.log("resetLevelProgress: Сохранение сброшенного прогресса в localStorage (ошибка SDK)...");
                        localStorage.setItem('gameProgress' , JSON.stringify(playerData.progress));
                        localStorage.removeItem('savedLevelPath');
                        localStorage.setItem('playerCoins', '0'); // <-- Сохраняем 0 монет
                        localStorage.setItem('playerUpgrades', JSON.stringify(playerData.upgrades));     // <<<=== Сохраняем пустой объект ===>>>
                        localStorage.setItem('unlockedTowers', JSON.stringify(playerData.unlockedTowers)); // <<<=== Сохраняем ['standard'] ===>>>

                        savedTo = 'localStorage (SDK error fallback)';
                        console.log(`resetLevelProgress: Сброшенный прогресс и монеты сохранены в ${savedTo}.`);
                    } catch ( lsError ) {
                        console.error("resetLevelProgress: Ошибка сохранения в localStorage (fallback):" , lsError);
                    }
                }
            }
    
            if ( !savedTo ) {
                console.warn("resetLevelProgress: Сброс применен локально, но не удалось сохранить его.");
            }
    
            // 3. Информируем пользователя и обновляем интерфейс
            alert("Прогресс уровней и монеты успешно сброшены.");
    
            // Закрываем настройки и возвращаемся в главное меню,
            // чтобы пользователь увидел изменения (например, кнопка "Продолжить" исчезнет)
            hideSettingsOverlay();
            showMainMenu(); // Обновит UI, включая монеты
    
        } // Конец функции resetLevelProgress

    /** Скрывает оверлей настроек */
    function hideSettingsOverlay () {
        // --- VVV Добавлено проигрывание звука при закрытии ---
        if ( audioManager ) audioManager.playSound('ui_click');
        // --- ^^^ ---
        saveSettings(); // Сохраняем настройки перед скрытием
        if ( settingsOverlay ) {
            settingsOverlay.classList.remove('visible');
            settingsOverlay.classList.add('hidden');
            console.log("Скрыт оверлей настроек.");
        }
    }

        /**
     * Показывает оверлей магазина.
     * Загружает актуальные данные и заполняет список башен.
     */
        function showShopOverlay() {
            if (!shopOverlay) {
                console.error("Элемент #shop-overlay не найден!");
                return;
            }
            // Обновляем отображение монет в шапке магазина
            if (shopCoinsValue) {
                shopCoinsValue.textContent = playerData?.coins || 0;
            }
            // Заполняем магазин товарами (функцию создадим позже)
            populateShopUI(); // <--- Вызов функции заполнения UI
            // Показываем сам оверлей
            shopOverlay.classList.remove('hidden');
            shopOverlay.classList.add('visible');
            console.log("Показан оверлей магазина.");
        }

    /**
     * Скрывает оверлей магазина.
     */
    function hideShopOverlay() {
        // Проигрываем звук клика при закрытии
        if ( audioManager ) audioManager.playSound('ui_click');
        // Скрываем оверлей
        if (shopOverlay) {
            shopOverlay.classList.remove('visible');
            shopOverlay.classList.add('hidden');
            console.log("Скрыт оверлей магазина.");
        }
    }

 // --- VVV НОВАЯ ФУНКЦИЯ: Заполнение UI Магазина VVV ---
       /**
     * Заполняет сетку магазина карточками башен.
     * Учитывает, какие башни уже разблокированы.
     */
       function populateShopUI() {
        if (!shopGrid) {
            console.error("populateShopUI: Элемент #shop-grid не найден!");
            return;
        }
        // Проверяем наличие конфигов и iconMap
        if (!window.TOWER_TYPES || !TOWER_SHOP_CONFIG || !iconMap) {
            console.warn("populateShopUI: TOWER_TYPES, TOWER_SHOP_CONFIG or iconMap not available yet.");
            shopGrid.innerHTML = '<p>Ошибка загрузки конфига...</p>';
            return;
        }

        shopGrid.innerHTML = ''; // Очищаем предыдущее содержимое

        // Получаем список разблокированных башен
        const unlockedTowers = playerData?.unlockedTowers || ['standard']; // Гарантируем массив со стандартом

        // Проходим по всем типам башен, определенным в основном конфиге
        for (const type in window.TOWER_TYPES) {
            const config = window.TOWER_TYPES[type]; // Базовый конфиг (статы)
            const shopConfig = TOWER_SHOP_CONFIG[type]; // Конфиг магазина (цена)

            if (!config || !shopConfig) {
                console.warn(`populateShopUI: Missing config for tower type "${type}". Skipping.`);
                continue; // Пропускаем, если нет одного из конфигов
            }

            // Проверяем, разблокирована ли уже эта башня
            const isUnlocked = unlockedTowers.includes(type);

            // --- Создаем карточку товара ---
            const shopItem = document.createElement('div');
            shopItem.classList.add('shop-item');
            shopItem.dataset.towerType = type; // Сохраняем тип для обработчика

            // Добавляем класс, если башня разблокирована
            if (isUnlocked) {
                shopItem.classList.add('unlocked');
            }

            // --- Верхний блок (Иконка + Название) ---
            const topDiv = document.createElement('div');
            topDiv.classList.add('shop-item-top');

            const imgDiv = document.createElement('div');
            imgDiv.classList.add('shop-item-image'); // Используем стили панели башен
            // --- VVV Используем iconMap из внешней области VVV ---
            imgDiv.textContent = iconMap[type] || type.substring(0, 1).toUpperCase();
            // --- ^^^ ---
            topDiv.appendChild(imgDiv);

            const nameDiv = document.createElement('div');
            nameDiv.classList.add('shop-item-name');
            nameDiv.textContent = config.name || type.charAt(0).toUpperCase() + type.slice(1);
            topDiv.appendChild(nameDiv);

            shopItem.appendChild(topDiv);

            // --- Средний блок (Характеристики) ---
            const statsDiv = document.createElement('div');
            statsDiv.classList.add('shop-item-stats');
            const statsToShow = []; // Массив статов для показа
            // Используем ту же логику сбора статов, что и в updateTowerSelectionUI
            const mapTileWidth = 16; // Используем дефолтное значение, т.к. игра не запущена
            // Добавляем основные статы (упрощенно)
            if (config.type === 'resource') {
                 statsToShow.push({ label: "Генерация", value: `${(config.resourceRate || 0).toFixed(1)}/с` });
            } else if (config.type === 'buff') {
                 statsToShow.push({ label: "Радиус", value: `${Math.round((config.buffRadius || 0) / mapTileWidth)} т.` });
                 let buffText = '';
                 if (config.buffType === window.BUFF_TYPES.DAMAGE) buffText = `Урон +${(config.buffValue * 100).toFixed(0)}%`;
                 else if (config.buffType === window.BUFF_TYPES.FIRE_RATE) buffText = `Скорость +${(config.buffValue * 100).toFixed(0)}%`;
                 else buffText = 'Эффект';
                 statsToShow.push({ label: "Сила", value: buffText });
            } else {
                 if (config.damage > 0 || config.aoeDamage > 0) statsToShow.push({ label: "Урон", value: `${config.damage || 0}${config.aoeDamage > 0 ? ` (+${config.aoeDamage} AoE)` : ''}` });
                 if (config.range > 0 || config.aoeRadius > 0) statsToShow.push({ label: "Дальность", value: `${Math.round((config.range || 0) / mapTileWidth)}${config.aoeRadius > 0 ? ` (${Math.round(config.aoeRadius / mapTileWidth)} AoE)` : ''} т.` });
                 if (config.fireRate > 0) statsToShow.push({ label: "Скоростр.", value: `${(config.fireRate || 0).toFixed(1)}/с` });
                 if (config.slowFactor > 0) statsToShow.push({ label: "Замедл.", value: `${(config.slowFactor * 100).toFixed(0)}% (${config.slowDuration}с)` });
            }
            // Отображаем собранные статы
            statsToShow.forEach(stat => {
                const item = document.createElement('div');
                item.classList.add('shop-stat-item');
                item.innerHTML = `<span class="shop-stat-label">${stat.label}:</span> <span class="shop-stat-value">${stat.value}</span>`;
                statsDiv.appendChild(item);
            });
            shopItem.appendChild(statsDiv);

            // --- Нижний блок (Цена / Кнопка Купить / Статус) ---
            const bottomDiv = document.createElement('div');
            bottomDiv.classList.add('shop-item-bottom');

            if (isUnlocked) { // Если уже разблокирована
                const unlockedText = document.createElement('span');
                unlockedText.classList.add('shop-item-unlocked');
                unlockedText.textContent = "✓ Разблокировано";
                bottomDiv.appendChild(unlockedText);
            } else { // Если еще не куплена
                const price = shopConfig.price;
                const canAfford = (playerData?.coins || 0) >= price;

                const buyButton = document.createElement('button');
                buyButton.classList.add('shop-item-buy-button');
                buyButton.innerHTML = `Купить 💰 ${price}`;
                buyButton.disabled = !canAfford; // Делаем неактивной, если не хватает монет
                buyButton.title = canAfford ? `Купить ${config.name || type}` : `Недостаточно монет (нужно ${price})`;

                // Добавляем обработчик клика для покупки
                buyButton.addEventListener('click', (event) => {
                    event.stopPropagation(); // Предотвращаем закрытие магазина, если клик был на кнопке
                    attemptPurchaseTower(type); // Вызываем функцию покупки
                });
                bottomDiv.appendChild(buyButton);
            }
            shopItem.appendChild(bottomDiv);

            // Добавляем готовую карточку в сетку магазина
            shopGrid.appendChild(shopItem);
        }
    }
    // --- ^^^ КОНЕЦ populateShopUI ^^^ ---

    // --- VVV НОВАЯ ФУНКЦИЯ: Попытка покупки башни VVV ---
    /**
     * Обрабатывает попытку покупки башни в магазине.
     * Проверяет монеты, обновляет данные игрока и сохраняет их.
     * @param {string} towerType - Тип башни для покупки.
     */
    async function attemptPurchaseTower(towerType) {
        console.log(`Attempting to purchase tower: ${towerType}`);
        if ( audioManager ) audioManager.playSound('ui_click'); // Звук клика

        const shopConfig = TOWER_SHOP_CONFIG[towerType];
        if (!shopConfig) {
            console.error(`Purchase failed: Shop config not found for type ${towerType}.`);
            alert("Ошибка: Не найдена информация о товаре.");
            return;
        }

        const price = shopConfig.price;
        const currentCoins = playerData?.coins || 0;

        // Проверка, не разблокирована ли уже
        if (playerData?.unlockedTowers?.includes(towerType)) {
            console.log(`Purchase skipped: Tower ${towerType} is already unlocked.`);
            // Можно показать короткое сообщение, если нужно
            // alert("Эта башня уже разблокирована!");
            return;
        }

        // Проверка цены (на всякий случай, т.к. кнопка должна быть disabled)
        if (price === undefined || price < 0) {
            console.error(`Purchase failed: Invalid price (${price}) for tower ${towerType}.`);
            alert("Ошибка: Некорректная цена товара.");
            return;
        }

        // Проверка монет
        if (currentCoins < price) {
            console.log(`Purchase failed: Not enough coins for ${towerType}. Need ${price}, have ${currentCoins}.`);
            alert(`Недостаточно монет! Нужно ${price}, у вас ${currentCoins}.`);
            return;
        }

        // --- Покупка возможна ---
        console.log(`Purchasing ${towerType} for ${price} coins...`);

        // 1. Списываем монеты
        playerData.coins = currentCoins - price;

        // 2. Добавляем башню в список разблокированных
        if (!playerData.unlockedTowers) { // Инициализация, если вдруг массива нет
            playerData.unlockedTowers = ['standard'];
        }
        if (!playerData.unlockedTowers.includes(towerType)) {
            playerData.unlockedTowers.push(towerType);
        }
        console.log(`Tower ${towerType} unlocked. Current unlocked:`, playerData.unlockedTowers);
        console.log(`Coins remaining: ${playerData.coins}`);

        // 3. Обновляем UI магазина немедленно
        if (shopCoinsValue) {
            shopCoinsValue.textContent = playerData.coins; // Обновляем монеты в шапке
        }
        populateShopUI(); // Перерисовываем магазин, чтобы кнопка стала "Разблокировано"

        // 4. Обновляем UI главного меню (монеты)
        const coinsValueElement = document.getElementById('coins-value');
        if (coinsValueElement) {
            coinsValueElement.textContent = playerData.coins;
        }

        // 5. Сохраняем обновленные данные игрока (монеты и башни)
        // Используем существующую функцию, но без levelPath и health, и с forceSave=true
        try {
            await window.savePlayerProgress(null, null, true); // Принудительное сохранение
            console.log("Player data saved successfully after purchase.");
            // Можно добавить звук успешной покупки
            // if (audioManager) audioManager.playSound('purchase_success');
        } catch (error) {
            console.error("Error saving player data after purchase:", error);
            alert("Произошла ошибка при сохранении покупки. Попробуйте еще раз.");
            // Теоретически, можно попробовать откатить покупку, но это усложнит логику
        }
    }
    // --- ^^^ КОНЕЦ attemptPurchaseTower ^^^ ---

    // --- VVV НОВАЯ ФУНКЦИЯ для поиска уровня для кнопки "Продолжить" VVV ---
    /**
     * Находит путь к самому первому доступному, но еще не пройденному (0 звезд) уровню.
     * Если все уровни пройдены, возвращает путь к последнему доступному уровню.
     * Возвращает null, если уровней нет или первый уровень недоступен.
     * @returns {string | null} - Путь к уровню или null.
     */
    function findContinueLevelPath () {
        const progress = playerData?.progress || {};
        let lastAvailableLevelPath = null; // Запоминаем последний доступный на случай, если все пройдено

        // Вспомогательная функция из populateLevelGrid для проверки доступа по сложности
        const checkDifficultyCompletion = ( targetDifficulty ) => {
            const levelsOfDifficulty = window.availableLevels.filter(l => l.difficulty === targetDifficulty);
            if ( levelsOfDifficulty.length === 0 ) return true;
            return levelsOfDifficulty.every(lvl => {
                const result = progress[ lvl.path ];
                return result && result.stars >= 1;
            });
        };

        // Итерируем по всем уровням
        for ( let index = 0 ; index < window.availableLevels.length ; index ++ ) {
            const level = window.availableLevels[ index ];
            let isLocked = false;

            // Проверяем блокировку (логика аналогична populateLevelGrid)
            if ( index > 0 ) {
                const currentDifficulty = level.difficulty || 1;
                if ( currentDifficulty > 1 ) {
                    const previousDifficultyCompleted = checkDifficultyCompletion(currentDifficulty - 1);
                    if ( !previousDifficultyCompleted ) {
                        isLocked = true;
                    } else {
                        const prevLevel = window.availableLevels[ index - 1 ];
                        if ( prevLevel.difficulty === currentDifficulty ) {
                            const prevLevelResult = progress[ prevLevel.path ];
                            if ( !prevLevelResult || prevLevelResult.stars < 1 ) {
                                isLocked = true;
                            }
                        }
                    }
                } else {
                    const prevLevelPath = window.availableLevels[ index - 1 ].path;
                    const prevLevelResult = progress[ prevLevelPath ];
                    if ( !prevLevelResult || prevLevelResult.stars < 1 ) {
                        isLocked = true;
                    }
                }
            }

            // Если уровень НЕ заблокирован
            if ( !isLocked ) {
                lastAvailableLevelPath = level.path; // Обновляем последний доступный
                const levelResult = progress[ level.path ];
                // Проверяем, пройден ли он (есть запись и хотя бы 1 звезда)
                if ( !levelResult || levelResult.stars < 1 ) {
                    // Найден первый доступный, но НЕ пройденный уровень! Это наша цель.
                    console.log(`findContinueLevelPath: Found first uncompleted available level: ${level.path}`);
                    return level.path;
                }
                // Если он пройден, продолжаем искать следующий не пройденный
            } else {
                // Если встретили заблокированный уровень, дальше искать не нужно
                // Кнопка "Продолжить" должна вести на последний доступный до этого момента
                console.log(`findContinueLevelPath: Hit locked level ${level.path}. Using last available: ${lastAvailableLevelPath}`);
                return lastAvailableLevelPath; // Может быть null, если даже первый заблокирован (не должно быть)
            }
        }

        // Если дошли до конца цикла, значит все доступные уровни пройдены.
        // Возвращаем путь к последнему доступному уровню.
        console.log(`findContinueLevelPath: All available levels completed. Returning last available: ${lastAvailableLevelPath}`);
        return lastAvailableLevelPath;
    }

    // --- ^^^ Конец новой функции ^^^ ---

    /** Показывает игровой контейнер */
    function showGame () {
        showScreenOrOverlay(null);
    }

    /** Заполняет сетку выбора уровней */
    function populateLevelGrid () {
        if ( !levelGrid ) return;
        levelGrid.innerHTML = ''; // Очищаем предыдущее содержимое
        const progress = playerData?.progress || {}; // Получаем прогресс игрока

        // --- VVV Вспомогательная функция для проверки прохождения ВСЕХ уровней заданной сложности VVV ---
        const checkDifficultyCompletion = ( targetDifficulty ) => {
            // Находим все уровни с ЭТОЙ сложностью
            const levelsOfDifficulty = window.availableLevels.filter(l => l.difficulty === targetDifficulty);
            // Если таких уровней нет, считаем, что сложность "пройдена" (чтобы не блокировать следующую)
            if ( levelsOfDifficulty.length === 0 ) {
                return true;
            }
            // Проверяем, что КАЖДЫЙ уровень этой сложности пройден (есть запись и >= 1 звезда)
            return levelsOfDifficulty.every(lvl => {
                const result = progress[ lvl.path ];
                return result && result.stars >= 1;
            });
        };
        // --- ^^^ ---

        // Проходим по всем доступным уровням
        window.availableLevels.forEach(( level , index ) => {
            // Создаем основной div для иконки уровня
            const levelDiv = document.createElement('div');
            levelDiv.classList.add('level-icon');
            levelDiv.dataset.levelPath = level.path; // Сохраняем путь к уровню

            // Создаем span для названия уровня
            const nameSpan = document.createElement('span');
            nameSpan.classList.add('level-name');
            nameSpan.textContent = level.name || `Уровень ${index + 1}`; // Используем имя или номер
            levelDiv.appendChild(nameSpan);

            // Создаем div для мета-информации (сложность, звезды)
            const metaDiv = document.createElement('div');
            metaDiv.classList.add('level-meta');

            // Создаем контейнер для индикаторов сложности
            const difficultyContainer = document.createElement('div');
            difficultyContainer.classList.add('difficulty-indicators');
            // Добавляем индикаторы сложности (кружочки или др.)
            const difficultyValue = level.difficulty || 1; // Сложность по умолчанию 1
            for ( let i = 0 ; i < difficultyValue ; i ++ ) {
                const indicator = document.createElement('span');
                indicator.classList.add('difficulty-indicator' , `difficulty-${difficultyValue}`);
                difficultyContainer.appendChild(indicator);
            }
            metaDiv.appendChild(difficultyContainer);

            // Создаем контейнер для звезд
            const starsContainer = document.createElement('div');
            starsContainer.classList.add('stars-indicators');
            const levelResult = progress[ level.path ]; // Результат прохождения этого уровня
            const starsEarned = levelResult?.stars || 0; // Количество заработанных звезд (0 по умолчанию)

            // Добавляем звезды (закрашенные или пустые)
            for ( let i = 0 ; i < MAX_STARS ; i ++ ) {
                const starSpan = document.createElement('span');
                starSpan.classList.add('star');
                starSpan.textContent = i < starsEarned ? '★' : '☆'; // Закрашенная или пустая
                if ( i < starsEarned ) starSpan.classList.add('filled'); // Добавляем класс для стиля
                starsContainer.appendChild(starSpan);
            }
            metaDiv.appendChild(starsContainer); // Добавляем звезды в мета-блок
            levelDiv.appendChild(metaDiv); // Добавляем мета-блок в иконку уровня

            // --- VVV Новая логика проверки блокировки VVV ---
            let isLocked = false;
            let lockReason = ""; // Для подсказки

            // Первый уровень всегда разблокирован
            if ( index === 0 ) {
                isLocked = false;
            } else {
                const currentDifficulty = level.difficulty || 1;
                // Уровень сложности > 1 требует прохождения ВСЕХ уровней сложности currentDifficulty - 1
                if ( currentDifficulty > 1 ) {
                    const previousDifficultyCompleted = checkDifficultyCompletion(currentDifficulty - 1);
                    if ( !previousDifficultyCompleted ) {
                        isLocked = true;
                        lockReason = `Пройдите все уровни сложности ${currentDifficulty - 1}`;
                    }
                        // Если предыдущая сложность пройдена, проверяем прохождение предыдущего уровня ТОЙ ЖЕ сложности (если он есть)
                    // Это позволит открывать уровни одной сложности по порядку
                    else if ( index > 0 ) {
                        const prevLevel = window.availableLevels[ index - 1 ];
                        // Проверяем только если предыдущий уровень той же сложности
                        if ( prevLevel.difficulty === currentDifficulty ) {
                            const prevLevelResult = progress[ prevLevel.path ];
                            if ( !prevLevelResult || prevLevelResult.stars < 1 ) {
                                isLocked = true;
                                lockReason = "Пройдите предыдущий уровень";
                            }
                        }
                        // Если предыдущий уровень был другой сложности, и та сложность пройдена,
                        // то этот уровень (первый в новой сложности) должен быть открыт.
                    }

                } else { // Для уровней сложности 1 (легкий)
                    // Используем старую логику: разблокирован, если предыдущий уровень пройден
                    const prevLevelPath = window.availableLevels[ index - 1 ].path;
                    const prevLevelResult = progress[ prevLevelPath ];
                    if ( !prevLevelResult || prevLevelResult.stars < 1 ) {
                        isLocked = true;
                        lockReason = "Пройдите предыдущий уровень";
                    }
                }
            }
            // --- ^^^ Конец новой логики проверки блокировки ^^^ ---

            // Применяем стили и обработчик в зависимости от блокировки
            if ( isLocked ) {
                levelDiv.classList.add('locked');
                levelDiv.title = lockReason || "Уровень заблокирован"; // Используем причину или общую фразу
            } else {
                // Если уровень разблокирован, добавляем обработчик клика
                levelDiv.addEventListener('click' , () => {
                    if ( audioManager ) audioManager.playSound('ui_click');
                    startGame(level.path); // Запускаем игру с этим уровнем
                });
            }
            // Добавляем готовую иконку уровня в сетку
            levelGrid.appendChild(levelDiv);
        });
    } // Конец функции populateLevelGrid

    /**
     * Создает или обновляет панель справа:
     * Либо список ДОСТУПНЫХ (разблокированных) башен для постройки,
     * либо информацию о выделенной башне.
     * На макс. уровне показывает текущие статы.
     */
    function updateTowerSelectionUI () {
        // Проверяем наличие контейнера
        if ( !towerListContainer ) {
            console.error("UI Error: Container #tower-list not found!");
            return;
        }
        // Проверяем наличие описаний типов башен и iconMap
        if ( !window.TOWER_TYPES || !iconMap ) {
            console.warn("Tower types or iconMap not available yet for UI update.");
            towerListContainer.innerHTML = '<p>Загрузка...</p>';
            return;
        }
        // Получаем ширину тайла карты, если игра запущена
        const mapTileWidth = gameInstance?.mapData?.tilewidth;

        // Очищаем предыдущее содержимое панели
        towerListContainer.innerHTML = '';

        // --- Сценарий 1: Башня выделена ---
        if ( gameInstance && gameInstance.selectedTower ) {
            const tower = gameInstance.selectedTower;
            const config = tower.baseConfig;
            const nextUpgradeLevelData = tower.getNextUpgradeData();

            // --- VVV Проверка mapTileWidth ПЕРЕД созданием infoPanel VVV ---
            const isRangeDependent = tower.type !== 'resource' && tower.type !== 'buff';
            if ( !mapTileWidth && isRangeDependent ) {
                towerListContainer.innerHTML = '<p>Ожидание данных карты...</p>';
                return;
            }
            // --- ^^^ ---

            const infoPanel = document.createElement('div');
            infoPanel.classList.add(nextUpgradeLevelData ? 'upgrade-panel' : 'maxlevel-panel');

            // Заголовок
            const title = document.createElement('h3');
            title.classList.add('panel-title');
            title.textContent = `${config.name || tower.type} (Ур. ${tower.level + 1})`;
            infoPanel.appendChild(title);

            // --- Блок выбора цели (ТОЛЬКО для снайпера) ---
            if ( tower.type === 'sniper' && tower.validTargetingModes.length > 1 ) {
                const targetModeDiv = document.createElement('div');
                targetModeDiv.classList.add('targeting-mode-selector');
                const currentModeLabel = document.createElement('span');
                currentModeLabel.classList.add('current-mode-label');
                let modeText = 'Цель: ';
                switch (tower.targetingMode) {
                    case 'nearest':      modeText += 'Ближе всех'; break;
                    case 'strongest':    modeText += 'Больше ХП'; break;
                    case 'air_priority': modeText += 'Воздушный'; break;
                    default:             modeText += 'Неизвестно';
                }
                currentModeLabel.textContent = modeText;
                targetModeDiv.appendChild(currentModeLabel);
                const buttonContainer = document.createElement('div');
                buttonContainer.classList.add('mode-buttons');
                const createModeButton = (mode, text, title) => {
                    if (!tower.validTargetingModes.includes(mode)) return;
                    const button = document.createElement('button');
                    button.textContent = text;
                    button.title = title;
                    button.classList.add('mode-button');
                    button.disabled = tower.targetingMode === mode;
                    button.addEventListener('click' , ( e ) => {
                        e.stopPropagation();
                        if ( audioManager ) audioManager.playSound('ui_click');
                        if ( gameInstance ) gameInstance.setSelectedTowerTargetingMode(mode);
                    });
                    buttonContainer.appendChild(button);
                };
                createModeButton('nearest', 'Ближний', 'Атаковать ближайшего врага');
                createModeButton('strongest', 'Здоровье', 'Атаковать врага с макс. здоровьем');
                createModeButton('air_priority', 'Воздух', 'Приоритет воздушным целям');
                targetModeDiv.appendChild(buttonContainer);
                infoPanel.appendChild(targetModeDiv);
            }
            // --- Конец блока режима цели ---

            // --- Блок выбора типа баффа (для баффера) ---
            if ( tower.type === 'buff' ) {
                const buffModeDiv = document.createElement('div');
                // Используем тот же класс для стилей
                buffModeDiv.classList.add('buff-type-selector'); // Или 'targeting-mode-selector'

                const currentModeLabel = document.createElement('span');
                currentModeLabel.classList.add('current-mode-label');
                let modeText = 'Режим: ';
                switch (tower.currentBuffMode) { // Смотрим на currentBuffMode
                    case window.BUFF_TYPES.DAMAGE:    modeText += 'Урон'; break;
                    case window.BUFF_TYPES.FIRE_RATE: modeText += 'Скорость'; break;
                    case 'dual':                      modeText += 'Двойной'; break; // <<< Новый режим
                    default:                          modeText += 'Неизвестно';
                }
                currentModeLabel.textContent = modeText;
                buffModeDiv.appendChild(currentModeLabel);

                const buffButtonContainer = document.createElement('div');
                buffButtonContainer.classList.add('mode-buttons');

                // Функция создания кнопки режима
                const createBuffModeButton = (modeId, text, title) => {
                    // Показываем кнопку, только если режим доступен
                    let isAvailable = tower.validBuffTypes.includes(modeId);
                    if (modeId === 'dual') isAvailable = tower.canUseDualMode; // Двойной режим проверяем по флагу

                    if (!isAvailable) return; // Не создаем кнопку, если режим недоступен

                    const button = document.createElement('button');
                    button.textContent = text;
                    button.title = title;
                    button.classList.add('mode-button');
                    button.disabled = tower.currentBuffMode === modeId; // Выключаем активный режим
                    button.addEventListener('click' , ( e ) => {
                        e.stopPropagation();
                        if ( audioManager ) audioManager.playSound('ui_click');
                        if ( gameInstance && tower.setBuffMode ) { // Используем новый метод башни
                            tower.setBuffMode(modeId);
                            // Обновляем UI немедленно, чтобы показать изменение
                            updateTowerSelectionUI();
                        }
                    });
                    buffButtonContainer.appendChild(button);
                };

                // Создаем кнопки для ВСЕХ потенциально доступных режимов
                createBuffModeButton(window.BUFF_TYPES.DAMAGE, 'Урон', 'Увеличивает урон');
                createBuffModeButton(window.BUFF_TYPES.FIRE_RATE, 'Скорость', 'Увеличивает скорострельность');
                createBuffModeButton('dual', 'Двойной', 'Усиливает Урон и Скорость (эффективность 70%)'); // <<< Кнопка для 'dual'

                // Добавляем контейнер кнопок, только если есть больше одного доступного режима
                if (buffButtonContainer.childElementCount > 1) {
                    buffModeDiv.appendChild(buffButtonContainer);
                    infoPanel.appendChild(buffModeDiv);
                } else if (buffButtonContainer.childElementCount === 1) {
                    // Если доступен только один режим, можно просто показать его текстом без кнопок
                    currentModeLabel.textContent = `Режим: ${buffButtonContainer.firstChild.textContent}`; // Берем текст из единственной кнопки
                    buffModeDiv.appendChild(currentModeLabel); // Добавляем только текст
                    infoPanel.appendChild(buffModeDiv);
                }
                // ===>>> НАЧАЛО НОВОГО БЛОКА ОПИСАНИЯ <<<===
                const currentEffectDiv = document.createElement('div');
                currentEffectDiv.classList.add('current-effect-description'); // Добавим класс для стилей
                currentEffectDiv.style.marginTop = '8px'; // Небольшой отступ сверху
                currentEffectDiv.style.fontSize = '0.9em'; // Чуть меньше основного текста
                currentEffectDiv.style.color = '#ddd';     // Цвет текста

                let effectDescription = "<strong>Текущий эффект:</strong> "; // Жирный заголовок
                let valuePercent = (tower.buffValue * 100).toFixed(0); // Базовый процент

                switch (tower.currentBuffMode) { // <--- Используем currentBuffMode!
                    case window.BUFF_TYPES.DAMAGE:
                        effectDescription += `Урон +${valuePercent}%`;
                        break;
                    case window.BUFF_TYPES.FIRE_RATE:
                        effectDescription += `Скорость +${valuePercent}%`;
                        break;
                    case 'dual':
                        // Для двойного режима показываем УМЕНЬШЕННЫЙ процент
                        const dualValuePercent = (tower.buffValue * tower.dualEffectMultiplier * 100).toFixed(0);
                        effectDescription += `Урон +${dualValuePercent}% и Скорость +${dualValuePercent}%`;
                        break;
                    default:
                        effectDescription += "Не выбран"; // Или другой текст по умолчанию
                }
                currentEffectDiv.innerHTML = effectDescription; // Используем innerHTML из-за <strong>
                infoPanel.appendChild(currentEffectDiv); // Добавляем div в панель
                // ===>>> КОНЕЦ НОВОГО БЛОКА ОПИСАНИЯ <<<===

            }
            // --- Конец блока типа баффа ---


            // --- Отображение улучшения УРОВНЯ или текущих статов ---
            if ( nextUpgradeLevelData ) {
                infoPanel.classList.add('clickable'); // Панель кликабельна для улучшения
                const nextLevelDiv = document.createElement('div');
                nextLevelDiv.classList.add('next-level-info');
                const statsTitle = document.createElement('p');
                statsTitle.classList.add('next-stats-title');
                statsTitle.textContent = `→ Уровень ${tower.level + 2}:`;
                nextLevelDiv.appendChild(statsTitle);
                const statsList = document.createElement('ul');
                statsList.classList.add('next-stats-list');

                // Проходим по ПРИРОСТАМ в данных следующего уровня
                for ( const key in nextUpgradeLevelData.stats ) {
                    // Ищем статы с приростом (delta...)
                    let statKey = '';
                    let deltaValue = nextUpgradeLevelData.stats[key];

                    if (key.startsWith('delta')) {
                        statKey = key.substring(5).charAt(0).toLowerCase() + key.substring(6);
                    } else {
                        // Пропускаем другие ключи (upgradeCost, colorRGBA и т.д.)
                        continue;
                    }

                    // Пропускаем нулевой или отсутствующий прирост
                    if (deltaValue === 0 || deltaValue === undefined || deltaValue === null) continue;

                    // Получаем ТЕКУЩЕЕ базовое значение стата из экземпляра башни
                    // Это значение уже включает бонусы от прошлых уровней и от дерева улучшений
                    const baseValueKey = `base${statKey.charAt(0).toUpperCase() + statKey.slice(1)}`;
                    const currentValueRaw = tower[baseValueKey];

                    // Пропускаем, если текущее значение не найдено у башни
                    if (currentValueRaw === undefined || currentValueRaw === null) {
                        console.warn(`updateTowerSelectionUI: Не найдено свойство ${baseValueKey} для стата ${statKey} у башни ${tower.type}`);
                        continue;
                    }

                    // Рассчитываем ожидаемое значение ПОСЛЕ применения ДЕЛЬТЫ УРОВНЯ
                    const nextValueRaw = currentValueRaw + deltaValue;

                    let label = statKey;
                    let currentValueFormatted = '?';
                    let nextValueFormatted = '?';
                    let showStat = true; // Флаг, показывать ли эту характеристику

                    // Форматируем значения для отображения
                    if (statKey === 'range' || statKey === 'aoeRadius' || statKey === 'buffRadius') {
                        label = 'Дальность';
                        if (mapTileWidth) {
                            currentValueFormatted = `${Math.round(currentValueRaw / mapTileWidth)}`;
                            nextValueFormatted = `${Math.round(nextValueRaw / mapTileWidth)}`;
                            // Добавляем " т." для тайлов
                            if(currentValueFormatted !== '?') currentValueFormatted += " т.";
                            if(nextValueFormatted !== '?') nextValueFormatted += " т.";
                        } else { showStat = false; } // Не показываем, если нет данных карты
                    } else if (statKey === 'fireRate') {
                        label = 'Скоростр.';
                        currentValueFormatted = `${currentValueRaw.toFixed(1)}/с`;
                        nextValueFormatted = `${nextValueRaw.toFixed(1)}/с`;
                    } else if (statKey === 'damage' || statKey === 'aoeDamage') {
                        label = statKey === 'damage' ? 'Урон' : 'Урон AoE';
                        currentValueFormatted = Math.round(currentValueRaw).toString();
                        nextValueFormatted = Math.round(nextValueRaw).toString();
                    } else if (statKey === 'slowFactor') {
                        label = 'Замедление';
                        currentValueFormatted = `${(currentValueRaw * 100).toFixed(0)}%`;
                        nextValueFormatted = `${(nextValueRaw * 100).toFixed(0)}%`;
                    } else if (statKey === 'slowDuration') {
                        label = 'Длит. замед.';
                        currentValueFormatted = `${currentValueRaw.toFixed(1)}с`;
                        nextValueFormatted = `${nextValueRaw.toFixed(1)}с`;
                    } else if (statKey === 'resourceRate') {
                        label = 'Генерация';
                        currentValueFormatted = `${currentValueRaw.toFixed(1)}/с`;
                        nextValueFormatted = `${nextValueRaw.toFixed(1)}/с`;
                    } else if (statKey === 'buffValue') {
                        label = 'Сила ауры';
                        currentValueFormatted = `+${(currentValueRaw * 100).toFixed(0)}%`;
                        nextValueFormatted = `+${(nextValueRaw * 100).toFixed(0)}%`;
                    } else if (statKey === 'projectileSpeed') {
                        label = 'Скор. снаряда';
                        currentValueFormatted = Math.round(currentValueRaw).toString();
                        nextValueFormatted = Math.round(nextValueRaw).toString();
                    } else if (statKey === 'projectileBaseSize') {
                        label = 'Размер снаряда';
                        currentValueFormatted = currentValueRaw.toFixed(1);
                        nextValueFormatted = nextValueRaw.toFixed(1);
                    } else {
                        // Если стат не опознан для форматирования, не показываем его
                        showStat = false;
                        console.warn(`updateTowerSelectionUI: Стат '${statKey}' не будет показан (нет форматирования).`);
                    }

                    // Создаем элемент списка, ТОЛЬКО если значение ДЕЙСТВИТЕЛЬНО меняется и стат нужно показывать
                    if (showStat && currentValueFormatted !== nextValueFormatted) {
                        const li = document.createElement('li');
                        li.innerHTML = `<span class="stat-label">${label}:</span> <span class="stat-value-prev">${currentValueFormatted}</span> → <span class="stat-value-next">${nextValueFormatted}</span>`;
                        statsList.appendChild(li);
                    }
                } // Конец for по статам апгрейда

                nextLevelDiv.appendChild(statsList);

                // Стоимость улучшения
                const costText = document.createElement('p');
                costText.classList.add('upgrade-cost');
                costText.innerHTML = `Улучшить: <span class="cost-value">$${nextUpgradeLevelData.cost}</span>`;
                nextLevelDiv.appendChild(costText);

                infoPanel.appendChild(nextLevelDiv);

                // Обработчик клика по всей панели для УЛУЧШЕНИЯ УРОВНЯ
                infoPanel.addEventListener('click' , () => {
                    if ( audioManager ) audioManager.playSound('ui_click');
                    if ( gameInstance && typeof gameInstance.attemptUpgradeSelectedTower === 'function' ) {
                        gameInstance.attemptUpgradeSelectedTower();
                    }
                    setTimeout(() => infoPanel.classList.remove('hover-effect') , 50);
                });

                // Обработчики для имитации hover на тач-устройствах
                let touchTimeout = null;
                infoPanel.addEventListener('touchstart' , ( e ) => {
                    document.querySelectorAll('.upgrade-panel.hover-effect').forEach(el => el.classList.remove('hover-effect'));
                    infoPanel.classList.add('hover-effect');
                    clearTimeout(touchTimeout);
                    touchTimeout = setTimeout(300);
                } , { passive : true });
                const removeHoverEffect = () => { clearTimeout(touchTimeout); infoPanel.classList.remove('hover-effect'); };
                infoPanel.addEventListener('touchend' , removeHoverEffect);
                infoPanel.addEventListener('touchcancel' , removeHoverEffect);
                infoPanel.addEventListener('touchmove' , ( e ) => { if ( touchTimeout ) { if ( e.touches.length > 0 ) { const touch = e.touches[ 0 ]; const rect = infoPanel.getBoundingClientRect(); if ( touch.clientX < rect.left || touch.clientX > rect.right || touch.clientY < rect.top || touch.clientY > rect.bottom ) { removeHoverEffect(); } } else { removeHoverEffect(); } } } , { passive : true });

            } else { // Максимальный уровень
                infoPanel.classList.remove('clickable'); // Панель не кликабельна для улучшения
                const currentStatsTitle = document.createElement('p');
                currentStatsTitle.classList.add('current-stats-title');
                currentStatsTitle.textContent = "Характеристики (Макс):";
                infoPanel.appendChild(currentStatsTitle);
                const statsList = document.createElement('ul');
                statsList.classList.add('current-stats-list');
                const currentStats = [];

                // --- Отображаем ТЕКУЩИЕ рабочие статы башни (уже с баффами ауры) ---
                // Это финальные значения, которые используются в игре
                if ( tower.type !== 'resource' && tower.type !== 'buff' ) { // Атакующие/замедляющие
                    if ( tower.damage > 0 || tower.aoeDamage > 0 ) currentStats.push({ label : "Урон" , value : `${tower.damage.toFixed(0)}` + ( tower.aoeDamage > 0 ? ` (+${tower.aoeDamage.toFixed(0)} AoE)` : '' ) });
                    if ( tower.range > 0 || tower.aoeRadius > 0 ) currentStats.push({ label : "Дальность" , value : `${mapTileWidth ? Math.round(tower.range / mapTileWidth) : tower.range.toFixed(0)} т.` + ( tower.aoeRadius > 0 ? ` (${mapTileWidth ? Math.round(tower.aoeRadius / mapTileWidth) : tower.aoeRadius.toFixed(0)} AoE)` : '' ) });
                    if ( tower.fireRate > 0 ) currentStats.push({ label : "Скорострельность" , value : `${tower.fireRate.toFixed(1)}/сек` });
                    if ( tower.slowFactor > 0 ) currentStats.push({ label : "Замедление" , value : `${( tower.slowFactor * 100 ).toFixed(0)}% (${tower.slowDuration.toFixed(1)}с)` });
                    if ( tower.projectileSpeed > 0 ) currentStats.push({ label : "Скор. снаряда" , value : `${Math.round(tower.projectileSpeed)}` });
                    if ( tower.projectileBaseSize > 0 ) currentStats.push({ label : "Размер снаряда" , value : `${tower.projectileBaseSize.toFixed(1)}` });
                    // Отображаем активные способности/бонусы
                    if (tower.hasShrapnel) currentStats.push({ label: "Способность", value: "Шрапнель"});
                    if (tower.hasDoubleTap) currentStats.push({ label: "Способность", value: "Двойной выстрел"});
                    if (tower.armorPiercingBonus > 0) currentStats.push({ label: "Бонус", value: `+${(tower.armorPiercingBonus*100).toFixed(0)}% vs Armor`});
                    if (tower.hasIceSplash) currentStats.push({ label: "Способность", value: "Лед. осколок"});
                } else if ( tower.type === 'resource' ) { // Ресурсная
                    currentStats.push({ label : "Генерация" , value : `${tower.resourceRate.toFixed(1)}/сек` });
                } else if ( tower.type === 'buff' ) { // Бафф
                    currentStats.push({ label : "Радиус ауры", value : `${mapTileWidth ? Math.round(tower.buffRadius / mapTileWidth) : tower.buffRadius.toFixed(0)} т.` });
                    let buffTypeText = '';
                    switch(tower.buffType) {
                        case window.BUFF_TYPES.DAMAGE: buffTypeText = 'Урон'; break;
                        case window.BUFF_TYPES.FIRE_RATE: buffTypeText = 'Скорость'; break;
                        default: buffTypeText = 'Эффект';
                    }
                    currentStats.push({ label : buffTypeText, value : `+${( tower.buffValue * 100 ).toFixed(0)}%` });
                }
                // --- ^^^ Конец сбора текущих статов ^^^ ---

                // Добавляем собранные статы в список
                currentStats.forEach(stat => {
                    const li = document.createElement('li');
                    li.innerHTML = `<span class="stat-label">${stat.label}:</span> <span class="stat-value">${stat.value}</span>`;
                    statsList.appendChild(li);
                });
                infoPanel.appendChild(statsList);
            } // Конец if/else (nextUpgrade / max level)

            // --- VVV Добавляем список МОДИФИКАЦИЙ ВСЕГДА VVV ---
            const modificationsElement = createModificationsList(tower);
            if (modificationsElement) {
                infoPanel.appendChild(modificationsElement); // Добавляем список модификаций
            }
            // --- ^^^ ---


            // --- ВСЕГДА ДОБАВЛЯЕМ КНОПКУ "ПРОДАТЬ" ---
            const sellButton = document.createElement('button');
            sellButton.classList.add('sell-tower-button');
            const totalCost = tower.getTotalCost();
            const sellPrice = Math.floor(totalCost * 0.7);
            sellButton.innerHTML = `Продать <span class="sell-price">(💰 ${sellPrice})</span>`;
            sellButton.title = `Продать башню за ${sellPrice} ресурсов (70% от вложенных ${totalCost})`;
            sellButton.addEventListener('click', (event) => {
                event.stopPropagation();
                if ( window.audioManager ) window.audioManager.playSound('ui_click');
                if ( gameInstance && typeof gameInstance.sellSelectedTower === 'function' ) {
                    gameInstance.sellSelectedTower();
                } else { console.error("Не удалось продать башню: gameInstance или метод sellSelectedTower не найден."); }
            });
            infoPanel.appendChild(sellButton);
            // --- Конец кнопки "Продать" ---

            // Добавляем собранную панель в контейнер
            towerListContainer.appendChild(infoPanel);

            // --- VVV ПОЛНЫЙ КОД - Сценарий 2: Башня НЕ выделена (ПОКАЗ СПИСКА БАШЕН) VVV ---
        } else {
            // Проверяем, есть ли mapTileWidth, он нужен для отображения дальности
            if ( !mapTileWidth && Object.values(window.TOWER_TYPES).some(t => t.range > 0 || t.aoeRadius > 0) ) {
                towerListContainer.innerHTML = '<p>Ожидание данных карты...</p>';
                return;
            }

            // Получаем список разблокированных башен
            const unlockedTowers = playerData?.unlockedTowers || ['standard'];
            console.log("Отображение списка башен для постройки. Разблокированы:", unlockedTowers); // Лог

            let displayedTowerCount = 0; // Счетчик показанных башен

            // Проходим по всем типам башен, определенным глобально
            for ( const type in window.TOWER_TYPES ) {
                // Проверяем, разблокирована ли башня
                if (!unlockedTowers.includes(type)) {
                    continue; // Пропускаем эту башню, если она не разблокирована
                }

                const config = window.TOWER_TYPES[ type ]; // Получаем конфигурацию башни УРОВНЯ 1
                if ( !config ) {
                    console.warn(`Конфиг для башни типа "${type}" не найден.`);
                    continue; // Пропускаем, если конфига нет
                }

                displayedTowerCount++; // Увеличиваем счетчик показанных

                // Создаем кнопку (контейнер) для башни
                const button = document.createElement('div');
                button.classList.add('tower-button');
                button.dataset.towerType = type; // Сохраняем тип в data-атрибут

                // Формируем подсказку для кнопки
                const descriptions = {
                    standard : "Универсальная атака." ,
                    sniper : "Дальний, мощный выстрел." ,
                    aoe : "Урон по области." ,
                    melee : "Атака вблизи." ,
                    slow : "Замедляет врагов." ,
                    resource : "Генерирует ресурсы." ,
                    buff : "Усиливает башни рядом."
                };
                const descriptionText = config.description || descriptions[ type ] || 'Нажмите для выбора';
                const towerName = config.name || type.charAt(0).toUpperCase() + type.slice(1);
                button.title = `${towerName}\n${descriptionText}\nЦена: ${config.cost}`;

                // Добавляем класс 'selected', если этот тип выбран для постройки
                button.classList.toggle('selected' , type === gameInstance?.currentlyPlacingTowerType);

                // --- Верхний блок кнопки (Иконка + Название/Описание) ---
                const topDiv = document.createElement('div');
                topDiv.classList.add('tower-top');

                // Иконка/Изображение
                const imgDiv = document.createElement('div');
                imgDiv.classList.add('tower-image');
                imgDiv.textContent = iconMap[ type ] || type.substring(0 , 1).toUpperCase(); // Используем iconMap
                topDiv.appendChild(imgDiv);

                // Блок с текстом (Название + Описание)
                const textInfoDiv = document.createElement('div');
                textInfoDiv.classList.add('tower-text-info');
                const nameDiv = document.createElement('div');
                nameDiv.classList.add('tower-name');
                nameDiv.textContent = towerName; // Используем переменную
                const descDiv = document.createElement('div');
                descDiv.classList.add('tower-description');
                descDiv.textContent = descriptionText; // Используем переменную
                textInfoDiv.appendChild(nameDiv);
                textInfoDiv.appendChild(descDiv);
                topDiv.appendChild(textInfoDiv);

                // --- Нижний блок кнопки (Характеристики УРОВНЯ 1) ---
                const bottomDiv = document.createElement('div');
                bottomDiv.classList.add('tower-bottom');
                const statsToShow = []; // Массив для собираемых статов

                // Добавляем цену всегда
                statsToShow.push({ label : "Цена" , value : `$${config.cost || 0}` });

                // Добавляем специфичные статы башни УРОВНЯ 1 в зависимости от типа
                if ( config.type === 'resource' ) {
                    statsToShow.push({ label : "Генерация" , value : `${( config.resourceRate || 0 ).toFixed(1)}/с` });
                } else if ( config.type === 'buff' ) {
                    statsToShow.push({
                        label : "Радиус ауры" ,
                        value : `${mapTileWidth ? Math.round(( config.buffRadius || 0 ) / mapTileWidth) : (config.buffRadius || 0)} т.`
                    });
                    let buffText = '';
                    if ( config.buffType === window.BUFF_TYPES.DAMAGE ) buffText = `Урон +${( config.buffValue * 100 ).toFixed(0)}%`;
                    else if ( config.buffType === window.BUFF_TYPES.FIRE_RATE ) buffText = `Скорость +${( config.buffValue * 100 ).toFixed(0)}%`;
                    else buffText = 'Усиление';
                    statsToShow.push({ label : "Эффект" , value : buffText });
                } else { // Для атакующих/замедляющих башен
                    if ( config.damage > 0 || config.aoeDamage > 0 ) {
                        statsToShow.push({
                            label : "Урон" ,
                            value : `${config.damage || 0}` + ( config.aoeDamage > 0 ? ` (+${config.aoeDamage} AoE)` : '' )
                        });
                    }
                    if ( config.range > 0 || config.aoeRadius > 0 ) {
                        statsToShow.push({
                            label : "Дальность" ,
                            value : `${mapTileWidth ? Math.round(( config.range || 0 ) / mapTileWidth) : (config.range || 0)}` + ( config.aoeRadius > 0 ? ` (${mapTileWidth ? Math.round(config.aoeRadius / mapTileWidth) : config.aoeRadius} AoE)` : '' ) + (mapTileWidth ? " т." : "")
                        });
                    }
                    if ( config.fireRate > 0 ) {
                        statsToShow.push({
                            label : "Скоростр." ,
                            value : `${( config.fireRate || 0 ).toFixed(1)}/с`
                        });
                    }
                    if ( config.slowFactor > 0 ) {
                        statsToShow.push({
                            label : "Замедл." ,
                            value : `${( config.slowFactor * 100 ).toFixed(0)}% (${config.slowDuration}с)`
                        });
                    }
                } // Конец if/else по типам башен

                // Отображаем собранные статы
                statsToShow.forEach(stat => {
                    const item = document.createElement('div');
                    item.classList.add('stat-item');
                    const labelSpan = document.createElement('span');
                    labelSpan.classList.add('stat-label');
                    labelSpan.textContent = stat.label + ":"; // Добавляем двоеточие для ясности
                    const valueSpan = document.createElement('span');
                    valueSpan.classList.add('stat-value');
                    valueSpan.textContent = stat.value;
                    item.appendChild(labelSpan);
                    item.appendChild(valueSpan);
                    bottomDiv.appendChild(item);
                });

                // Собираем кнопку
                button.appendChild(topDiv);
                button.appendChild(bottomDiv);

                // Добавляем обработчик клика для выбора башни
                button.addEventListener('click' , () => {
                    // Проигрываем звук клика
                    if ( audioManager ) audioManager.playSound('ui_click');
                    // Вызываем метод выбора башни в игре
                    if ( gameInstance && typeof gameInstance.selectTowerToPlace === 'function' ) {
                        gameInstance.selectTowerToPlace(type);
                    } else {
                        console.error("Не удалось выбрать башню: gameInstance или метод selectTowerToPlace не найден.");
                    }
                });

                // Добавляем кнопку в контейнер
                towerListContainer.appendChild(button);
            } // Конец for по типам башен

            // Если не было показано ни одной башни
            if (displayedTowerCount === 0) {
                const p = document.createElement('p');
                p.textContent = "Нет доступных башен.";
                p.style.textAlign = 'center';
                p.style.fontSize = '0.9em';
                p.style.color = '#aaa';
                towerListContainer.appendChild(p);
            }
        } // --- ^^^ КОНЕЦ ПОЛНОГО КОДА Сценария 2 ^^^ ---

    } // Конец функции updateTowerSelectionUI
// --- ^^^ КОНЕЦ ПОЛНОГО КОДА ФУНКЦИИ ^^^ ---
    
    // Экспорт функции в window
    window.updateTowerSelectionUI = updateTowerSelectionUI;


    // --- Функции Настроек ---

    /** Сохраняет настройки. Приоритет: Yandex SDK, затем localStorage. */
    async function saveSettings () {
        // Проверяем доступность хранилища
        if ( !window.localStorage && !ysdkInstance ) {
            console.warn("Невозможно сохранить настройки: localStorage и SDK недоступны.");
            return;
        }

        // Получаем текущее состояние Mute из AudioManager
        const currentMuteState = audioManager?.isMuted ?? false;

        // Собираем объект настроек из UI и состояния Mute
        const settings = {
            volumeMaster : volumeMasterSlider?.value ,
            volumeMusic : volumeMusicSlider?.value ,
            volumeSfx : volumeSfxSlider?.value ,
            quality : qualitySelect?.value ,
            isMuted : currentMuteState ,
            showFps : showFpsToggle?.checked ,
            pauseAnimations : pauseAnimToggle?.checked ,
            autoSpeedX1 : autoSpeedX1Toggle?.checked // <-- ДОБАВЛЕНО: Сохраняем состояние нового чекбокса
        };

        console.log("Подготовка к сохранению настроек:" , settings);
        let savedTo = '';

        // Пытаемся сохранить в SDK
        if ( ysdkInstance ) {
            try {
                const player = await ysdkInstance.getPlayer({ scopes : false });
                let currentPlayerData = await player.getData() || {};
                currentPlayerData.gameSettings = settings;
                await player.setData(currentPlayerData , true);
                playerData = currentPlayerData;
                savedTo = 'Yandex SDK';
                console.log("Настройки сохранены в SDK.");
            } catch ( sdkError ) {
                console.error("Ошибка сохранения настроек в Yandex SDK:" , sdkError);
                if ( window.localStorage ) {
                    try {
                        localStorage.setItem('gameSettings' , JSON.stringify(settings));
                        playerData.gameSettings = settings;
                        savedTo = 'localStorage (ошибка SDK)';
                        console.log(`Настройки сохранены в ${savedTo}.`);
                    } catch ( lsError ) {
                        console.error("Ошибка сохранения настроек в localStorage (fallback):" , lsError);
                    }
                }
            }
        } else {
            console.warn("SDK не инициализирован. Сохранение настроек в localStorage.");
            if ( window.localStorage ) {
                try {
                    localStorage.setItem('gameSettings' , JSON.stringify(settings));
                    playerData.gameSettings = settings;
                    savedTo = 'localStorage (SDK недоступен)';
                    console.log(`Настройки сохранены в ${savedTo}.`);
                } catch ( lsError ) {
                    console.error("Ошибка сохранения настроек в localStorage:" , lsError);
                }
            }
        }

        if ( !savedTo ) {
            console.warn("Не удалось сохранить настройки ни в SDK, ни в localStorage.");
            playerData.gameSettings = settings;
            console.log("Локальный playerData.gameSettings обновлен, но сохранение не удалось.");
        }

        // Применяем настройки немедленно
        applySettings(settings);
    } // Конец функции saveSettings

    /** Загружает настройки. Приоритет: Yandex SDK (из playerData), затем localStorage. */
    function loadSettings () {
        let settings = {}; // Объект для хранения загруженных настроек
        let loadedFrom = 'defaults'; // Откуда были загружены настройки

        // 1. Проверяем данные из SDK (playerData)
        if ( playerData && playerData.gameSettings && Object.keys(playerData.gameSettings).length > 0 ) {
            settings = playerData.gameSettings;
            loadedFrom = 'Yandex SDK Data';
            // 2. Если в SDK нет, проверяем localStorage
        } else if ( window.localStorage ) {
            try {
                const saved = localStorage.getItem('gameSettings');
                if ( saved ) { // Если что-то найдено в localStorage
                    settings = JSON.parse(saved); // Пытаемся распарсить JSON
                    loadedFrom = 'localStorage';
                }
                // Если в localStorage пусто, settings останется пустым объектом {}
            } catch ( e ) {
                console.error("Ошибка загрузки/парсинга настроек из localStorage:" , e);
                settings = {}; // Сбрасываем к дефолту при ошибке
            }
        } else {
            console.warn("LocalStorage не доступен, загрузка из него невозможна.");
        }
        // Если нигде не нашли, settings будет {}, и будут применены дефолты ниже

        console.log(`Настройки загружены из: ${loadedFrom}` , settings);

        // 3. Устанавливаем значения в элементы UI, используя загруженные settings или дефолты
        if ( volumeMasterSlider ) {
            // Используем ?? для установки дефолтного значения, если в settings его нет
            volumeMasterSlider.value = settings.volumeMaster ?? 0.8; // Дефолт 80%
            updateVolumeLabel(volumeMasterValue , volumeMasterSlider.value); // Обновляем текст рядом
        }
        if ( volumeMusicSlider ) { // Для будущей музыки
            volumeMusicSlider.value = settings.volumeMusic ?? 0.6; // Дефолт 60%
            updateVolumeLabel(volumeMusicValue , volumeMusicSlider.value);
        }
        if ( volumeSfxSlider ) {
            volumeSfxSlider.value = settings.volumeSfx ?? 0.9; // Дефолт 90%
            updateVolumeLabel(volumeSfxValue , volumeSfxSlider.value);
        }
        if ( qualitySelect ) {
            qualitySelect.value = settings.quality ?? 'high'; // Дефолт 'high'
        }
        if ( showFpsToggle ) {
            showFpsToggle.checked = settings.showFps ?? true; // Дефолт true (показывать)
        }
        if ( pauseAnimToggle ) {
            pauseAnimToggle.checked = settings.pauseAnimations ?? true; // Дефолт true (анимировать)
        }
        if ( autoSpeedX1Toggle ) { // <-- ДОБАВЛЕНО: Установка значения для нового чекбокса
            autoSpeedX1Toggle.checked = settings.autoSpeedX1 ?? false; // Дефолт false (выключено)
        }


        // 4. Применяем загруженные или дефолтные настройки к игре и звуку
        applySettings(settings); // Эта функция вызовет методы audioManager

        // 5. Дополнительно обновляем состояние Mute в AudioManager и текст кнопки
        // Это нужно на случай, если applySettings вызвался до полной инициализации audioManager
        if ( audioManager ) {
            // Сохраняем загруженное/дефолтное состояние Mute и громкости в AudioManager
            audioManager.isMuted = settings.isMuted ?? false;
            audioManager.savedMasterVolume = parseFloat(settings.volumeMaster ?? 0.8);
            audioManager.savedSfxVolume = parseFloat(settings.volumeSfx ?? 0.9);
            // Обновляем текст кнопки через глобальную функцию
            window.updateMuteButtonText(audioManager.isMuted);
            // Если Mute включен, убедимся, что громкость masterGain = 0
            if ( audioManager.isMuted && audioManager.masterGain ) {
                audioManager.masterGain.gain.value = 0;
            }
        } else {
            // Если менеджера нет, просто обновляем кнопку
            window.updateMuteButtonText(settings.isMuted ?? false);
        }
    } // Конец функции loadSettings

    /** Применяет настройки к игре и UI, включая звук. */
    function applySettings ( settings = null ) {
        // Если настройки не переданы, пытаемся их получить из playerData или localStorage
        if ( !settings ) {
            settings = playerData?.gameSettings || {}; // Пытаемся взять из данных игрока
            // Дополнительная проверка localStorage, если playerData пуст
            if ( ( !settings || Object.keys(settings).length === 0 ) && window.localStorage ) {
                try {
                    const s = localStorage.getItem('gameSettings');
                    if ( s ) settings = JSON.parse(s);
                } catch ( e ) {
                    console.error("Ошибка парсинга настроек из localStorage в applySettings:" , e);
                    settings = {}; // Сброс при ошибке
                }
            }
            settings = settings || {}; // Гарантируем, что settings - это объект
        }
        console.log("Применение настроек:" , settings);

        // --- Применение настроек графики ---
        const lowQuality = settings.quality === 'low';
        // Применяем к рендереру, если он существует
        if ( gameInstance?.renderer ) {
            gameInstance.renderer.setQualityMode(lowQuality);
        }
        // Сохраняем флаг в gameInstance, если он существует
        if ( gameInstance ) {
            gameInstance.lowQualityMode = lowQuality;
        }

        // Показ/скрытие счетчика FPS
        const shouldShowFps = settings?.showFps ?? true; // По умолчанию показывать
        if ( uiFpsContainer ) {
            uiFpsContainer.classList.toggle('fps-hidden' , !shouldShowFps);
        }

        // Включение/выключение анимаций на паузе
        const showPauseAnims = settings?.pauseAnimations ?? true; // По умолчанию включены
        if ( gameInstance ) {
            // Если анимации были выключены, а теперь включены - перезапускаем их
            if ( showPauseAnims && !gameInstance.showPauseAnimations && typeof gameInstance.resetPauseAnimation === 'function' ) {
                gameInstance.resetPauseAnimation();
            }
            gameInstance.showPauseAnimations = showPauseAnims;
        }

        // --- ДОБАВЛЕНО: Передача настройки Авто x1 в экземпляр игры ---
        const autoSpeedX1Enabled = settings?.autoSpeedX1 ?? false; // Дефолт false
        if ( gameInstance ) {
            gameInstance.autoSpeedX1Enabled = autoSpeedX1Enabled;
            console.log(`Game instance autoSpeedX1Enabled set to: ${gameInstance.autoSpeedX1Enabled}`);
        }
        // --- КОНЕЦ ДОБАВЛЕННОГО БЛОКА ---

        // --- Применение настроек звука ---
        if ( audioManager ) { // Проверяем, что AudioManager создан
            // Получаем значения громкости из настроек или используем дефолты
            const masterVol = parseFloat(settings.volumeMaster ?? 0.8);
            const sfxVol = parseFloat(settings.volumeSfx ?? 0.9);
            // const musicVol = parseFloat(settings.volumeMusic ?? 0.6); // Для будущей музыки

            // Устанавливаем громкость через методы AudioManager
            audioManager.setMasterVolume(masterVol);
            audioManager.setSfxVolume(sfxVol);
            // audioManager.setMusicVolume(musicVol); // Раскомментировать, когда будет музыка

            // Применяем состояние Mute
            const muteState = settings.isMuted ?? false; // false по умолчанию
            // Метод toggleMute сам проверит текущее состояние и применит нужное
            audioManager.toggleMute(muteState);

        } else {
            // Если AudioManager еще не создан (например, при самом первом запуске)
            // Просто обновляем текст кнопки Mute на основе загруженных настроек
            // Громкость применится позже, когда AudioManager инициализируется
            console.warn("applySettings: AudioManager not ready, only updating mute button text.");
            window.updateMuteButtonText(settings.isMuted ?? false);
        }
    } // Конец функции applySettings

    /** Обновляет текстовую метку громкости */
    function updateVolumeLabel ( labelElement , value ) {
        if ( labelElement ) labelElement.textContent = `${Math.round(value * 100)}%`;
    }

    /** Обновляет текст кнопки Mute */
    function updateMuteButtonText ( isMuted ) {
        if ( muteToggleButton ) muteToggleButton.textContent = isMuted ? "Вкл. звук" : "Выкл. звук";
    }

    window.updateMuteButtonText = updateMuteButtonText; // <--- Убедитесь, что эта строка здесь

    /** Переключает состояние Mute (заглушения всех звуков). */
    function toggleMute () {
        // Проверяем, существует ли AudioManager
        if ( audioManager ) {
            // Определяем НОВОЕ состояние Mute (противоположное текущему)
            const shouldBeMuted = !audioManager.isMuted;

            // Вызываем метод toggleMute в AudioManager, передавая новое состояние
            // Этот метод сам изменит громкость masterGain и обновит текст кнопки
            audioManager.toggleMute(shouldBeMuted);

            // Сохраняем все настройки (включая новое состояние Mute)
            saveSettings();

            // Проигрываем звук клика ПОСЛЕ выполнения всех действий
            audioManager.playSound('ui_click');
        } else {
            // Если AudioManager не готов, просто выводим предупреждение
            // и обновляем текст кнопки для визуальной обратной связи
            console.warn("AudioManager не инициализирован, Mute не работает корректно.");
            // Получаем текущий текст кнопки (или пустую строку)
            const currentText = muteToggleButton?.textContent || '';
            // Определяем новое состояние по тексту кнопки
            const nowMuted = !currentText.includes("Вкл");
            // Обновляем текст кнопки
            updateMuteButtonText(nowMuted);
            // Сохранить настройки в этом случае может быть нелогично,
            // так как реальное состояние звука не изменилось.
            // Можно либо не сохранять, либо сохранять "желаемое" состояние.
            // Пока не будем сохранять, если audioManager не готов.
        }
    } // Конец функции toggleMute

    // --- Обработчики Событий ---

    /** Обрабатывает изменение размера окна */
    function resizeCanvas () {
        if ( !canvasElement || !gl ) return;
        const container = document.getElementById('game-container');
        if ( !container ) return;
        const width = container.clientWidth;
        const height = container.clientHeight;
        if ( canvasElement.width !== width || canvasElement.height !== height ) {
            canvasElement.width = width;
            canvasElement.height = height;
            console.log(`Canvas resized to: ${width}x${height}`);
            try {
                const bw = gl.drawingBufferWidth;
                const bh = gl.drawingBufferHeight;
                gl.viewport(0 , 0 , bw , bh);
                console.log(`WebGL viewport set to: ${bw}x${bh}`);
            } catch ( e ) {
                console.error("Error setting viewport:" , e);
                return;
            }
            if ( gameInstance?.onResize ) try {
                gameInstance.onResize();
            } catch ( e ) {
                console.error("Error calling gameInstance.onResize:" , e);
            }
        }
    }

    /** Обрабатывает НАЖАТИЕ указателя на Canvas */
    function handlePointerDownEvent ( event ) {
        if ( !gameInstance || !canvasElement || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        // Игнорируем клики на панели башен для размещения башни
        if ( towerSelectionPanel && towerSelectionPanel.contains(event.target) ) {
            return;
        }
        if ( event.pointerType === 'touch' || event.target === canvasElement ) event.preventDefault();
        if ( gameInstance?.handlePointerDown ) try {
            gameInstance.handlePointerDown(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerDown:" , e);
        }
    }

    /** Обрабатывает ДВИЖЕНИЕ указателя (на window) */
    function handlePointerMoveEvent ( event ) {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        if ( gameInstance?.handlePointerMove ) try {
            gameInstance.handlePointerMove(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerMove:" , e);
        }
    }

    /** Обрабатывает ОТПУСКАНИЕ указателя (на window) */
    function handlePointerUpEvent ( event ) {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( gameInstance?.handlePointerUp ) try {
            gameInstance.handlePointerUp(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerUp:" , e);
        }
    }

    /** Обрабатывает колесо мыши на Canvas */
    function handleWheelEvent ( event ) {
        if ( !gameInstance || !canvasElement || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        // Не зумим, если колесо над панелью башен
        if ( towerSelectionPanel && towerSelectionPanel.contains(event.target) ) {
            return;
        }
        if ( gameInstance?.handleWheel ) try {
            gameInstance.handleWheel(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handleWheel:" , e);
        }
    }

    /** Отключает действие по умолчанию */
    function preventDefaultAction ( e ) {
        e.preventDefault();
    }

    /** Переключает состояние паузы игры (между pauseSimple и resume). */
    function toggleSimplePause () {
        // Проверяем, что игра запущена и видна
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        // Блокируем переключение, если открыты оверлеи настроек или меню паузы
        if ( settingsOverlay?.classList.contains('visible') || inGamePauseMenu?.classList.contains('visible') ) return;

        // Проигрываем звук клика перед действием
        if ( audioManager ) audioManager.playSound('ui_click');

        // Переключаем состояние паузы
        if ( gameInstance.isPaused ) { // Если игра на паузе - снимаем с паузы
            if ( gameInstance?.resume ) {
                gameInstance.resume(); // Метод resume возобновит и звук
            } else {
                console.error("toggleSimplePause: gameInstance.resume() not found!");
            }
        } else { // Если игра не на паузе - ставим на паузу
            if ( gameInstance?.pauseSimple ) {
                gameInstance.pauseSimple(); // Метод pauseSimple приостановит звук
            } else {
                console.error("toggleSimplePause: gameInstance.pauseSimple() not found!");
            }
        }
    }    // Конец функции toggleSimplePause

    /** Обрабатывает нажатия клавиш */
    function handleKeyDown ( event ) {
        // --- Обработка Escape ---
        if ( event.code === 'Escape' ) {
            if ( settingsOverlay?.classList.contains('visible') ) {
                // Закрываем настройки (звук клика внутри hideSettingsOverlay)
                hideSettingsOverlay();
            } else if ( gameInstance && gameContainer.classList.contains('visible') ) {
                // Переключаем меню паузы (играем звук перед переключением)
                if ( audioManager ) audioManager.playSound('ui_click');
                toggleInGamePauseMenuVisibility();
            }
            event.preventDefault(); // Предотвращаем стандартное действие Escape
            return; // Выходим, чтобы не обрабатывать другие клавиши
        }

        // --- Обработка Пробела (для паузы/воспроизведения) ---
        // Проверяем, что игра запущена, видна и НЕТ активных оверлеев/меню
        if ( event.code === 'Space' &&
            gameInstance &&
            gameContainer.classList.contains('visible') &&
            !settingsOverlay?.classList.contains('visible') &&
            !inGamePauseMenu?.classList.contains('visible') ) {
            // Переключаем простую паузу (звук клика внутри toggleSimplePause)
            toggleSimplePause();
            event.preventDefault(); // Предотвращаем прокрутку страницы пробелом
            return; // Выходим
        }

        // --- Блокировка остальных клавиш, если игра неактивна или есть оверлеи ---
        if ( !gameInstance ||
            !gameContainer.classList.contains('visible') ||
            settingsOverlay?.classList.contains('visible') ||
            inGamePauseMenu?.classList.contains('visible') ) {
            return; // Игнорируем остальные клавиши
        }

        // --- Обработка цифр для смены скорости ---
        let handled = false; // Флаг, что клавиша была обработана
        switch (event.code) {
            case 'Digit1': // Скорость 1x
                // Играем звук, только если скорость ДЕЙСТВИТЕЛЬНО меняется
                if ( audioManager && gameInstance.gameSpeed !== 1.0 ) {
                    audioManager.playSound('ui_click');
                }
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(1.0);
                handled = true;
                break;
            case 'Digit2': // Скорость 2x
                if ( audioManager && gameInstance.gameSpeed !== 2.0 ) {
                    audioManager.playSound('ui_click');
                }
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(2.0);
                handled = true;
                break;
            case 'Digit3': // Скорость 3x
                if ( audioManager && gameInstance.gameSpeed !== 3.0 ) {
                    audioManager.playSound('ui_click');
                }
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(3.0);
                handled = true;
                break;
            // Можно добавить другие горячие клавиши здесь
        }

        // Если клавиша была обработана, предотвращаем стандартное действие
        if ( handled ) {
            event.preventDefault();
        }
    } // Конец функции handleKeyDown

    /** Обрабатывает изменение видимости вкладки */
    function handleVisibilityChange () {
        // Проверяем, есть ли экземпляр игры и виден ли игровой контейнер
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) {
            // Если игра не запущена или скрыта (например, в меню), ничего не делаем
            return;
        }

        if ( document.hidden ) {
            // Вкладка стала НЕ активной
            console.log("Tab hidden.");
            // Если игра была запущена (не на паузе), ставим её на паузу
            if ( !gameInstance.isPaused ) {
                console.log("Game was running, pausing game and suspending audio...");
                // Закрываем оверлей настроек, если он был открыт
                if ( settingsOverlay?.classList.contains('visible') ) {
                    hideSettingsOverlay();
                }
                // Используем pauseSimple, чтобы не показывать меню паузы
                if ( gameInstance?.pauseSimple ) {
                    gameInstance.pauseSimple(); // Этот метод вызовет audioManager.suspendContext()
                }
            } else {
                // Игра УЖЕ была на паузе (например, пользователем).
                // На всякий случай приостанавливаем звук, если он вдруг активен.
                console.log("Game was already paused, ensuring audio is suspended.");
                if ( audioManager ) {
                    audioManager.suspendContext();
                }
            }
        } else {
            // Вкладка стала АКТИВНОЙ
            console.log("Tab visible.");
            // Пытаемся возобновить AudioContext, если он был приостановлен
            if ( audioManager ) {
                audioManager.resumeContext();
            }
            // Игру НЕ возобновляем автоматически. Пользователь должен сделать это сам.
            // Это соответствует поведению Яндекс Игр.
            console.log("Audio context resumed (if suspended). Game remains paused if it was.");
        }
    } // Конец функции handleVisibilityChange

    /** Обработчик паузы от SDK (реклама) */
    function handleSdkPause () {
        // Проверяем, есть ли экземпляр игры и виден ли игровой контейнер
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        console.log("SDK requested pause (likely ads).");

        // Если игра не была на паузе, ставим её на паузу (без меню)
        if ( !gameInstance.isPaused ) {
            console.log("Game was running, pausing game and suspending audio for ads...");
            if ( settingsOverlay?.classList.contains('visible') ) hideSettingsOverlay();
            if ( gameInstance?.pauseSimple ) {
                gameInstance.pauseSimple(); // Этот метод вызовет audioManager.suspendContext()
            }
        } else {
            // Игра уже была на паузе, но нужно убедиться, что звук приостановлен
            console.log("Game was already paused, ensuring audio is suspended for ads.");
            if ( audioManager ) {
                audioManager.suspendContext();
            }
        }
    } // Конец функции handleSdkPause

    /** Обработчик возобновления от SDK (реклама) */
    function handleSdkResume () {
        // Проверяем, есть ли экземпляр игры и виден ли игровой контейнер
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        console.log('SDK requested resume (ads finished).');

        // Возобновляем AudioContext
        if ( audioManager ) {
            audioManager.resumeContext();
            console.log("AudioManager Context resumed.");
        }
        // Игру НЕ возобновляем автоматически, оставляем на паузе.
        console.log("Game remains paused after ads.");
    } // Конец функции handleSdkResume

    /** Показывает/скрывает меню паузы (для Esc / кнопки Меню UI) */
    function toggleInGamePauseMenuVisibility () {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) {
            //console.log("toggleInGamePauseMenuVisibility: Игра не запущена или не видна.");
            return;
        }
        if ( settingsOverlay?.classList.contains('visible') ) {
            //console.log("toggleInGamePauseMenuVisibility: Заблокировано оверлеем настроек.");
            return; // Не трогаем, если открыты настройки
        }

        if ( inGamePauseMenu?.classList.contains('visible') ) {
            // Если меню паузы СЕЙЧАС видно, то мы его СКРЫВАЕМ
            hideInGamePauseMenu();
            //console.log("toggleInGamePauseMenuVisibility: Меню паузы скрыто. Игра остается на паузе (если была).");
            // Не вызываем resume здесь
        } else {
            // --- Если меню паузы СЕЙЧАС НЕ видно ---

            // Проверяем, нужно ли ставить игру на паузу ИЛИ она уже на паузе
            if ( !gameInstance.isPaused ) {
                // Игра НЕ на паузе: ставим паузу и показываем меню через gameInstance.pause()
                if ( gameInstance?.pause ) {
                    //console.log("toggleInGamePauseMenuVisibility: Игра не на паузе. Вызов gameInstance.pause() для показа меню и установки паузы.");
                    gameInstance.pause(); // Этот метод ставит паузу и вызывает showInGamePauseMenu
                } else {
                    console.warn("toggleInGamePauseMenuVisibility: gameInstance.pause() не найден.");
                    // Запасной вариант (не рекомендуется):
                    // if(gameInstance) gameInstance.isPaused = true;
                    // showInGamePauseMenu();
                }
            } else {
                // --- VVV ИГРА УЖЕ НА ПАУЗЕ (например, через pauseSimple) VVV ---
                // Просто ПОКАЗЫВАЕМ меню, не меняя состояние паузы.
                //console.log("toggleInGamePauseMenuVisibility: Игра уже была на паузе, просто показываем меню.");
                showInGamePauseMenu(); // Используем нашу функцию показа меню
                // --- ^^^ КОНЕЦ ДОБАВЛЕННОГО БЛОКА ^^^ ---
            }
        }
    }

    /** Скрывает оверлей выбора уровня */
    function hideLevelSelectOverlay () {
        // Проигрываем звук клика
        if ( audioManager ) audioManager.playSound('ui_click');
        // Скрываем оверлей
        if ( levelSelectOverlay ) {
            levelSelectOverlay.classList.remove('visible');
            levelSelectOverlay.classList.add('hidden');
            console.log("Скрыт оверлей выбора уровня.");
        }
    }

        /** Настраивает все обработчики событий UI и системных событий. */
        function setupEventHandlers ( sdk ) { // sdk передается для обработки событий рекламы
            console.log("Настройка обработчиков событий...");
    
            // --- Инициализация AudioManager при первом взаимодействии пользователя ---
            const initAudioOnInteraction = async () => {
                console.log('!!! User interaction detected. Checking audio initialization...');
                if ( !audioInitialized && audioManager ) {
                    console.log("!!! Initializing AudioManager via interaction...");
                    await audioManager.init(soundFiles);
                    audioInitialized = true;
                    loadSettings();
                    console.log("!!! AudioManager initialized (or attempted) via interaction.");
                } else {
                    console.log(`!!! Audio check: Initialized=${audioInitialized}, Manager exists=${!!audioManager}`);
                }
                document.body.removeEventListener('click' , initAudioOnInteraction , true);
                document.body.removeEventListener('touchstart' , initAudioOnInteraction , true);
            };
            document.body.addEventListener('click' , initAudioOnInteraction , { capture : true , once : true });
            document.body.addEventListener('touchstart' , initAudioOnInteraction , { capture : true , once : true });
    
    
            // --- Основные обработчики окна и canvas ---
            window.addEventListener('resize' , resizeCanvas);
            document.addEventListener('visibilitychange' , handleVisibilityChange);
            window.addEventListener('keydown' , handleKeyDown);
            window.addEventListener('pointermove' , handlePointerMoveEvent);
            window.addEventListener('pointerup' , handlePointerUpEvent);
            window.addEventListener('pointercancel' , handlePointerUpEvent);
            window.addEventListener('pointerleave' , handlePointerUpEvent);
    
            if ( canvasElement ) {
                canvasElement.addEventListener('contextmenu' , preventDefaultAction);
                canvasElement.addEventListener('pointerdown' , handlePointerDownEvent);
                canvasElement.addEventListener('wheel' , handleWheelEvent , { passive : false });
                canvasElement.style.touchAction = "none";
            }
    
            // --- Обработчики кнопок ---
    
            // Главное меню
            startNewGameButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                startGame(defaultStartLevel);
            });
            // --- VVV Обновляем обработчик кнопки "Продолжить" VVV ---
            continueGameButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                // Берем путь из data-атрибута, который установили в showMainMenu
                const continuePath = continueGameButton.dataset.continuePath;
                if ( continuePath ) {
                    startGame(continuePath);
                } else {
                    // На всякий случай, если кнопка видима, а пути нет - запускаем первый уровень
                    console.error("Continue button clicked, but data-continue-path is missing! Starting default level.");
                    startGame(defaultStartLevel);
                }
            });
            // --- ^^^ ---
            levelSelectButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showLevelSelect();
            });
            // --- VVV Обновляем вызов для кнопки настроек VVV ---
            settingsButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showSettingsOverlay('mainMenu'); // Указываем источник 'mainMenu'
            });
            // --- ^^^ ---

            skillsButton?.addEventListener('click', () => {
                if (audioManager) audioManager.playSound('ui_click');
                showSkillsOverlay();
            });
            skillsOverlayCloseButton?.addEventListener('click', hideSkillsOverlay);
            // --- ^^^ ---


            // --- VVV Обработчик для кнопки Магазина VVV ---
            shopButton?.addEventListener('click', () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showShopOverlay(); // Вызываем функцию показа магазина
            });
            // --- ^^^ ---
    
            // Оверлей выбора уровня
            levelSelectBackButton?.addEventListener('click' , hideLevelSelectOverlay);
            levelSelectOverlayCloseButton?.addEventListener('click' , hideLevelSelectOverlay);
    
            // --- VVV Обработчик для кнопки закрытия Магазина VVV ---
            shopOverlayCloseButton?.addEventListener('click', hideShopOverlay);
            // --- ^^^ ---
    
            // Настройки
            settingsOverlayCloseButton?.addEventListener('click' , hideSettingsOverlay);
            volumeMasterSlider?.addEventListener('input' , () => {
                updateVolumeLabel(volumeMasterValue , volumeMasterSlider.value);
                if ( audioManager ) audioManager.setMasterVolume(volumeMasterSlider.value);
            });
            volumeMusicSlider?.addEventListener('input' , () => {
                updateVolumeLabel(volumeMusicValue , volumeMusicSlider.value);
                // if (audioManager) audioManager.setMusicVolume(volumeMusicSlider.value);
            });
            volumeSfxSlider?.addEventListener('input' , () => {
                updateVolumeLabel(volumeSfxValue , volumeSfxSlider.value);
                if ( audioManager ) audioManager.setSfxVolume(sfxSlider.value);
            });
            qualitySelect?.addEventListener('change' , saveSettings);
            muteToggleButton?.addEventListener('click' , toggleMute);
            showFpsToggle?.addEventListener('change' , saveSettings);
            pauseAnimToggle?.addEventListener('change' , saveSettings);
            autoSpeedX1Toggle?.addEventListener('change' , saveSettings);
    
            // --- VVV Добавляем обработчик для кнопки сброса VVV ---
            resetProgressButton?.addEventListener('click' , resetLevelProgress);
            // --- ^^^ ---
    
            // Меню паузы (внутриигровое)
            resumeGameButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                hideInGamePauseMenu();
                if ( gameInstance?.resume ) gameInstance.resume();
            });
            // --- VVV Обновляем вызов для кнопки настроек VVV ---
            inGameSettingsButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showSettingsOverlay('pauseMenu'); // Указываем источник 'pauseMenu'
            });
            // --- ^^^ ---
            exitToMainMenuButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                hideInGamePauseMenu();
                if ( gameInstance?.stop ) gameInstance.stop();
                gameInstance = null;
                showMainMenu();
            });
    
            // Кнопки скорости
            console.log("Привязка обработчиков кнопок скорости...");
            for ( const speedKey in uiSpeedButtons ) {
                const button = uiSpeedButtons[ speedKey ];
                const speedValue = parseFloat(speedKey);
                if ( button ) {
                    button.addEventListener('click' , ( ( speedToSet ) => {
                        return () => {
                            if ( gameInstance && gameInstance.isRunning ) {
                                if ( audioManager && gameInstance.gameSpeed !== speedToSet ) {
                                    audioManager.playSound('ui_click');
                                }
                                if ( gameInstance.setGameSpeed ) {
                                    gameInstance.setGameSpeed(speedToSet);
                                } else {
                                    console.error("Метод gameInstance.setGameSpeed не найден!");
                                }
                            } else {
                                console.warn(`Нельзя изменить скорость: игра не запущена.`);
                            }
                        };
                    } )(speedValue));
                    console.log(`Обработчик для кнопки скорости ${speedValue}x привязан.`);
                } else {
                    console.warn(`Кнопка скорости ${speedKey}x не найдена в DOM!`);
                }
            }
    
            // Кнопки игрового UI (Пауза/Меню)
            uiPauseButton?.addEventListener('click' , toggleSimplePause);
            uiOpenPauseMenuButton?.addEventListener('click' , toggleInGamePauseMenuVisibility);
    
            // Обработчики событий SDK (если SDK передан)
            if ( sdk?.adv?.on ) {
                try {
                    sdk.adv.on('pause' , handleSdkPause);
                    sdk.adv.on('resume' , handleSdkResume);
                    console.log("Подписки на события SDK adv (pause/resume) установлены.");
                } catch ( err ) {
                    console.error("Ошибка привязки слушателей событий SDK adv:" , err);
                }
            } else {
                console.log("SDK не передан или не поддерживает события adv, обработчики не установлены.");
            }
    
            // Кнопки на экранах конца игры (Победа/Поражение)
            console.log("Привязка обработчиков кнопок конца игры...");
            winRetryButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                if ( window.currentLevelPath ) startGame(window.currentLevelPath);
                else {
                    console.error("Не найден путь уровня для перезапуска!");
                    showMainMenu();
                }
            });
            winNextLevelButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                const currentLevelIndex = window.availableLevels.findIndex(l => l.path === window.currentLevelPath);
                const nextLevelIndex = currentLevelIndex + 1;
                // Проверяем, есть ли следующий уровень в списке
                if ( nextLevelIndex >= 0 && nextLevelIndex < window.availableLevels.length ) {
                    const nextLevelPath = window.availableLevels[ nextLevelIndex ].path;
                    // Просто запускаем следующий уровень. Логика блокировки сработает в populateLevelGrid,
                    // а startGame сама по себе не должна запускать заблокированный уровень (хотя доп. проверка не помешает).
                    startGame(nextLevelPath);
                } else {
                    // Если следующего уровня нет (это был последний)
                    console.log("Следующий уровень не найден (возможно, это последний). Возврат в меню.");
                    showMainMenu(); // Возвращаемся в главное меню
                }
            });
            winMainMenuButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showMainMenu();
            });
            loseRetryButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                if ( window.currentLevelPath ) startGame(window.currentLevelPath);
                else {
                    console.error("Не найден путь уровня для перезапуска!");
                    showMainMenu();
                }
            });
            loseReviveButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                alert("Функция возрождения пока не доступна.");
            });
            loseMainMenuButton?.addEventListener('click' , () => {
                if ( audioManager ) audioManager.playSound('ui_click');
                showMainMenu();
            });
    
            // Кнопка переключения панели башен
            if ( toggleTowerPanelButton && towerSelectionPanel ) {
                if ( !toggleTowerPanelButton.dataset.listenerAttached ) {
                    toggleTowerPanelButton.addEventListener('click' , ( event ) => {
                        event.stopPropagation();
                        if ( audioManager ) audioManager.playSound('ui_click');
                        const isHidden = towerSelectionPanel.classList.toggle('panel-hidden');
                        console.log(`Панель башен переключена. Скрыта: ${isHidden}`);
                        if ( isHidden && gameInstance && !gameInstance.selectedTower ) {
                            if ( gameInstance.selectTowerToPlace ) {
                                gameInstance.selectTowerToPlace(null);
                            }
                        } else if ( !isHidden ) {
                            if ( typeof window.updateTowerSelectionUI === 'function' ) {
                                setTimeout(window.updateTowerSelectionUI , 0);
                            }
                        }
                    });
                    toggleTowerPanelButton.dataset.listenerAttached = 'true';
                    console.log("Обработчик кнопки переключения панели башен привязан.");
                }
            } else {
                console.error("Кнопка переключения панели или сама панель не найдены!");
            }

            // --- VVV Обработчик для кнопки закрытия модального окна улучшений VVV ---
            upgradeDetailsCloseButton?.addEventListener('click', hideUpgradeDetailsModal);
            // --- ^^^ ---

            // Закрытие модального окна по клику на оверлей (вне контента)
            upgradeDetailsModal?.addEventListener('click', (event) => {
                if (event.target === upgradeDetailsModal) { // Клик именно по оверлею
                    hideUpgradeDetailsModal();
                }
            });

    
            // Первоначальное обновление UI панели башен (на случай, если TOWER_TYPES уже загружены)
            updateTowerSelectionUI();
            console.log("Настройка всех обработчиков событий завершена.");
        
    } // Конец функции setupEventHandlers

    function showTowerPanel () {
        if ( towerSelectionPanel && towerSelectionPanel.classList.contains('panel-hidden') ) {
            console.log("showTowerPanel called");
            towerSelectionPanel.classList.remove('panel-hidden');
        }
    }

    window.showTowerPanel = showTowerPanel; // Экспорт

    function hideTowerPanel () {
        if ( towerSelectionPanel && !towerSelectionPanel.classList.contains('panel-hidden') ) {
            console.log("hideTowerPanel called");
            towerSelectionPanel.classList.add('panel-hidden');
        }
    }

    window.hideTowerPanel = hideTowerPanel; // Экспорт


    /** Инициализирует WebGL контекст и шейдеры */
    async function initWebGLCore () {
        console.log("Инициализация ядра WebGL...");
        canvasElement = document.getElementById('game-canvas');
        if ( !canvasElement ) {
            console.error("Фатально: Canvas 'game-canvas' не найден!");
            return false;
        }
        try {
            gl = canvasElement.getContext('webgl' , {
                alpha : true ,
                antialias : false ,
                depth : false ,
                stencil : false ,
                powerPreference : 'low-power' ,
                premultipliedAlpha : false ,
                preserveDrawingBuffer : false
            }) || canvasElement.getContext('experimental-webgl');
            if ( !gl ) throw new Error("WebGL не поддерживается.");
            console.log("WebGL контекст получен.");
        } catch ( error ) {
            console.error("Фатально: Не удалось получить WebGL контекст." , error);
            alert(`Ошибка WebGL: ${error.message}`);
            return false;
        }
        console.log("Загрузка шейдеров...");
        try {
            const vsTexturePath = 'shaders/texture_uv.vert'; // <-- ИЗМЕНЕНО
            const fsTexturePath = 'shaders/texture_uv.frag'; // <-- ИЗМЕНЕНО

            const vsBasicPath = 'shaders/basic.vert';
            const fsBasicPath = 'shaders/basic.frag';
            //const vsTexturePath = 'shaders/texture.vert';
            const fsRipplePath = 'shaders/ripple.frag';
            //const fsTexturePath = 'shaders/texture.frag';
            const fsBubblePath = 'shaders/bubble.frag';
            const vsTilemapPath = 'shaders/tilemap.vert';
            const fsTilemapPath = 'shaders/tilemap.frag';
            const vsCirclePath = 'shaders/circle.vert';
            const fsCirclePath = 'shaders/circle.frag';
            const vsAuraPath = 'shaders/aura.vert'; // Путь к вершинному шейдеру ауры
            const fsAuraPath = 'shaders/aura.frag'; // Путь к фрагментному шейдеру ауры
            // --- VVV Добавляем пути для Blit шейдера VVV ---
            const vsBlitPath = 'shaders/blit.vert';
            const fsBlitPath = 'shaders/blit.frag';
            [
                window.shaderPrograms.basic ,
                window.shaderPrograms.ripple ,
                window.shaderPrograms.texture , // <-- Использует texture_uv
                window.shaderPrograms.bubble ,
                window.shaderPrograms.tilemap ,
                window.shaderPrograms.circle,
                window.shaderPrograms.aura,
                // --- VVV Добавляем blit в Promise.all VVV ---
                window.shaderPrograms.blit
            ] = await Promise.all([
                initShaderProgram(gl , vsBasicPath , fsBasicPath) ,
                initShaderProgram(gl , vsTexturePath , fsRipplePath) , // Ripple может использовать тот же вертексный
                initShaderProgram(gl , vsTexturePath , fsTexturePath) , // <<<=== Основной текстурный шейдер
                initShaderProgram(gl , vsTexturePath , fsBubblePath) ,  // Bubble тоже может
                initShaderProgram(gl , vsTilemapPath , fsTilemapPath) ,
                initShaderProgram(gl , vsCirclePath , fsCirclePath),
                initShaderProgram(gl, vsAuraPath, fsAuraPath),
                // --- VVV Добавляем вызов для Blit VVV ---
                initShaderProgram(gl, vsBlitPath, fsBlitPath)
            ]);
            // --- VVV Добавляем проверку для Blit VVV ---
            if ( Object.values(window.shaderPrograms).some(p => !p) || !window.shaderPrograms.blit ) {
                throw new Error("Не удалось инициализировать одну или несколько шейдерных программ (включая blit).");
            }
            // --- ^^^ ---
            console.log("Шейдеры загружены и скомпилированы.");
        } catch ( error ) {
            console.error("Ошибка инициализации шейдеров:" , error);
            return false;
        }
        return true;
    }

    /** Запускает игру с указанным уровнем */
    async function startGame ( levelPath ) {
        console.log(`!!! startGame called for level: ${levelPath}`); // Лог с путем уровня

        // --- 1. Инициализация AudioManager (если нужно) ---
        if (!audioInitialized && audioManager) {
            console.log("!!! startGame - Ensuring AudioManager is initialized (fallback)...");
            // Используем try...catch на случай ошибки инициализации звука
            try {
                await audioManager.init(soundFiles);
                audioInitialized = true;
                loadSettings(); // Загружаем настройки ПОСЛЕ инициализации звука
            } catch (audioError) {
                console.error("!!! startGame - Error initializing AudioManager on fallback:", audioError);
                // Игра может продолжаться без звука
            }
        } else if (audioManager && !audioManager.isReady && !audioManager.isLoading) {
            console.warn("!!! startGame - AudioManager exists but not ready. Re-initializing...");
            try {
                await audioManager.init(soundFiles);
                audioInitialized = true;
                loadSettings();
            } catch (audioError) {
                console.error("!!! startGame - Error re-initializing AudioManager:", audioError);
            }
        } else {
            console.log(`!!! startGame - Audio check: Initialized=${audioInitialized}, Ready=${audioManager?.isReady}, Loading=${audioManager?.isLoading}`);
        }

        // --- 2. Проверки пути и доступности уровня ---
        if ( !levelPath ) {
            console.error("startGame Error: Не указан путь к уровню!");
            showMainMenu(); // Показываем меню, если нет пути
            return; // Выход
        }
        const levelIndex = window.availableLevels.findIndex(l => l.path === levelPath);
        if ( levelIndex === - 1 ) {
            console.error(`startGame Error: Уровень ${levelPath} не найден в availableLevels!`);
            showMainMenu(); // Показываем меню, если уровень не найден
            return; // Выход
        }
        // Примечание: Логика *блокировки* уровня должна проверяться перед вызовом startGame
        // (например, в обработчике клика по иконке уровня), здесь мы предполагаем, что уровень доступен.
        console.log(`Запуск игры с уровнем: ${levelPath}`);

        // --- 3. Сохранение ПОСЛЕДНЕГО ЗАПУЩЕННОГО уровня ---
        playerData.savedLevel = levelPath; // Обновляем локально
        try {
            if (ysdkInstance) {
                console.log("startGame: Attempting to save last played level via SDK...");
                const player = await ysdkInstance.getPlayer({ scopes: false });
                let currentData = await player.getData() || {}; // Получаем текущие данные
                currentData.savedLevel = levelPath; // Обновляем только путь
                await player.setData(currentData, true); // Сохраняем обратно
                playerData = currentData; // Обновляем локальную копию полными данными
                console.log("startGame: Last played level saved to SDK.");
            } else if (window.localStorage) {
                console.log("startGame: Saving last played level to localStorage (SDK unavailable).");
                localStorage.setItem('savedLevelPath', levelPath);
                // Убедимся, что playerData имеет базовую структуру, если она пуста
                playerData.progress = playerData.progress || {};
                playerData.gameSettings = playerData.gameSettings || {};
            } else {
                console.warn("startGame: Cannot save last played level - SDK and localStorage unavailable.");
            }
        } catch (error) {
            console.error("startGame: Error saving last played level:", error);
            // Fallback на localStorage при ошибке SDK
            if (window.localStorage) {
                try {
                    console.log("startGame: Saving last played level to localStorage (SDK error fallback).");
                    localStorage.setItem('savedLevelPath', levelPath);
                    playerData.progress = playerData.progress || {};
                    playerData.gameSettings = playerData.gameSettings || {};
                } catch (lsError) {
                    console.error("startGame: Error saving last played level to localStorage (fallback):", lsError);
                }
            }
        }
        // --- Конец блока сохранения ---

        // --- 4. Проверка WebGL и шейдеров ---
        if ( !gl || !window.shaderPrograms?.basic ) { // Проверяем базовый шейдер как индикатор
            console.error("startGame Error: WebGL или базовые шейдеры не инициализированы.");
            alert("Критическая ошибка: Не удалось инициализировать графику.");
            showMainMenu(); // Возврат в меню
            return; // Выход
        }

        // --- 5. Остановка предыдущей игры, если она была ---
        if ( gameInstance ) {
            console.warn("Остановка предыдущего экземпляра игры...");
            if ( gameInstance.stop ) {
                try {
                    gameInstance.stop(); // Вызываем метод остановки
                } catch (stopError) {
                    console.error("Ошибка при вызове gameInstance.stop():", stopError);
                }
            }
            gameInstance = null; // Обнуляем ссылку
        }

        // --- 6. Показ загрузчика и игрового контейнера ---
        if ( loadingOverlay ) loadingOverlay.classList.remove('hidden'); // Показываем загрузчик
        showScreenOrOverlay(null); // Показываем игровой контейнер (скрывая меню)
        window.currentLevelPath = levelPath; // Обновляем глобальный путь текущего уровня

        // --- 7. Загрузка данных карты и ресурсов ---
        let mapData = null;
        let tilesetURLs = [];
        let fishTexture = null;
        let tilesetImageObjects = {};
        let levelWaveConfig = null;
        let levelTimeBetweenWaves = null;
        // --- VVV Объект для хранения ЗАГРУЖЕННЫХ текстур мышей VVV ---
        let loadedMouseTextures = {};

        try { // Загрузка карты .json
            console.log(`Загрузка карты: ${levelPath}`);
            const response = await fetch(levelPath);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            mapData = await response.json();
            console.log("Карта загружена.");

            // --- VVV Загрузка waveConfig ИЗ КАРТЫ (убедись, что работает) VVV ---
            let timeProp = null; let wavesProp = null;
            if (mapData.properties && Array.isArray(mapData.properties)) {
                timeProp = mapData.properties.find(p => p.name === "timeBetweenWaves");
                wavesProp = mapData.properties.find(p => p.name === "waves");
            }
            levelTimeBetweenWaves = timeProp?.value ?? 10.0;
            if (wavesProp?.type === 'string' && typeof wavesProp.value === 'string') {
                try { levelWaveConfig = JSON.parse(wavesProp.value); }
                catch (e) { console.error(`Ошибка парсинга waves: ${e}`); levelWaveConfig = []; }
            } else { levelWaveConfig = []; }
            if (!Array.isArray(levelWaveConfig)) levelWaveConfig = [];
            console.log(`Загружено ${levelWaveConfig.length} волн из карты.`);


            // Сбор URL тайлсетов для загрузки
            if ( mapData.tilesets?.length > 0 ) {
                const mapURL = new URL(levelPath , window.location.href); // Базовый URL для относительных путей
                mapData.tilesets.forEach(ts => {
                    if ( ts.image ) { // Если у тайлсета есть изображение
                        try {
                            // Преобразуем относительный путь к тайлсету в абсолютный
                            const resolvedImageURL = new URL(ts.image , mapURL);
                            const imagePath = resolvedImageURL.pathname; // Получаем путь
                            if ( !tilesetURLs.includes(imagePath) ) {
                                tilesetURLs.push(imagePath); // Добавляем в список для загрузки
                            }
                            ts.resolvedImagePath = imagePath; // Сохраняем разрешенный путь в данных тайлсета
                        } catch ( urlError ) {
                            console.error(`Ошибка обработки URL тайлсета '${ts.image}' в карте ${levelPath}:`, urlError);
                        }
                    }
                });
            } else if ( mapData?.layers?.some(l => l.type === 'tilelayer' && l.data?.some(gid => gid > 0)) ) {
                // Если есть тайловые слои с тайлами, но нет информации о тайлсетах - это ошибка
                throw new Error("В карте есть тайлы, но отсутствуют данные о тайлсетах (tilesets).");
            }
        } catch ( error ) {
            console.error(`Критическая ошибка загрузки или обработки карты ${levelPath}:` , error);
            alert(`Ошибка загрузки уровня: ${error.message}. Пожалуйста, попробуйте еще раз или выберите другой уровень.`);
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden'); // Скрываем загрузчик
            showMainMenu(); // Возврат в меню
            return; // Выход
        }

        try { // Блок загрузки текстур и изображений
            console.log("Загрузка графических ресурсов...");
            const promises = [
                loadTexture(gl, 'public/images/fish_paused.png').then(tex => fishTexture = tex)
            ];

            // --- VVV Добавляем загрузку ВСЕХ текстур мышей VVV ---
            for (const type in MOUSE_SPRITESHEET_PATHS) {
                const path = MOUSE_SPRITESHEET_PATHS[type];
                promises.push(
                    loadTexture(gl, path).then(tex => {
                        loadedMouseTextures[`mouse_${type}`] = tex; // Ключ: mouse_standard, mouse_armored, ...
                        console.log(`Текстура мыши '${type}' загружена.`);
                    }).catch(err => {
                        console.error(`Не удалось загрузить текстуру мыши '${type}' по пути: ${path}`, err);
                        // Важно: не прерываем загрузку остальных из-за одной ошибки
                    })
                );
            }
            // Добавляем промисы для загрузки изображений тайлсетов
            tilesetURLs.forEach(url => promises.push(
                loadImage(url).then(img => tilesetImageObjects[ url ] = img)
            ));
            // Ждем завершения всех загрузок
            await Promise.all(promises);
            console.log("Графические ресурсы загружены.");

            // Проверяем, что основные текстуры загрузились
            if ( !fishTexture ) throw new Error("Текстура рыбки (fish_paused.png) не загрузилась.");
            if (!loadedMouseTextures.mouse_standard) {
                console.error("Критическая ошибка: текстура для стандартной мыши (mouse_standard) не загрузилась!");
                throw new Error("Необходимая текстура мыши отсутствует.");
            }

            // Проверяем, что все изображения тайлсетов загружены
            if ( tilesetURLs.length > 0 && Object.keys(tilesetImageObjects).length !== tilesetURLs.length ) {
                console.warn("Не все изображения тайлсетов были успешно загружены. Карта может отображаться некорректно.");
                // Не прерываем игру, но выводим предупреждение
            }
        } catch ( error ) {
            console.error("Критическая ошибка загрузки графических ресурсов:" , error);
            alert(`Ошибка загрузки ресурсов: ${error.message}.`);
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden'); // Скрываем загрузчик
            showMainMenu(); // Возврат в меню
            return; // Выход
        }

        // --- 8. Создание и запуск Game ---
        try {
            // Собираем ОБЩИЙ объект текстур для передачи в Game
            const texturesForGame = {
                fish: fishTexture,
                ...loadedMouseTextures // Добавляем все загруженные текстуры мышей
            };

            gameInstance = new window.Game(
                canvasElement, gl, ysdkInstance, window.shaderPrograms,
                texturesForGame,
                mapData, tilesetImageObjects,
                levelWaveConfig, levelTimeBetweenWaves,
                playerData // <<<=== ДОБАВЛЯЕМ playerData КАК АРГУМЕНТ ===>>>
            );

            console.log("Экземпляр Game успешно создан.");

            // Обновляем UI панели башен после создания игры
            updateTowerSelectionUI();
            // Применяем текущие настройки к новой игре
            applySettings(); // Применит громкость, качество и т.д.

            // Запускаем игровой цикл с небольшой задержкой,
            // чтобы браузер успел отрисовать начальное состояние
            setTimeout(() => {
                if ( gameInstance?.start ) {
                    gameInstance.start(); // Вызываем метод start у экземпляра Game
                    console.log("Игровой цикл запущен (gameInstance.start() вызван).");
                    // Скрываем оверлей загрузки ПОСЛЕ запуска игры
                    if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
                    // Проигрываем звук начала игры, если аудио готово
                    if (audioManager && audioManager.isReady) {
                        // Дополнительная задержка для звука, чтобы он не прерывался стартовыми операциями
                        setTimeout(() => {
                            if(audioManager.audioContext?.state === 'running') {
                                audioManager.playSound('start_game');
                            } else {
                                console.warn("startGame: Cannot play start_game sound, AudioContext not running after game start.");
                            }
                        }, 150); // Небольшая задержка для звука
                    } else {
                        console.warn("startGame: AudioManager not ready, cannot play start_game sound.");
                    }
                } else {
                    // Эта ошибка не должна возникать, если конструктор Game отработал
                    console.error("startGame FATAL: Метод gameInstance.start() не найден после успешного создания Game!");
                    throw new Error("Метод gameInstance.start() не найден.");
                }
            } , 50); // Небольшая задержка перед gameInstance.start()

        } catch ( error ) { // Перехватываем ошибку при создании/запуске Game
            console.error("Фатально: Ошибка при создании или запуске экземпляра Game." , error);
            console.error("Stack trace:", error.stack);
            alert(`Критическая ошибка инициализации игры: ${error.message}. Возврат в главное меню.`);
            gameInstance = null; // Обнуляем ссылку на случай частичной инициализации
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden'); // Скрываем загрузчик
            showMainMenu(); // Показываем главное меню
            // Не делаем return здесь, чтобы IIFE могла завершиться
        }
    } // Конец функции startGame

    // --- Точка Входа ---
    async function main () {
        console.log("Запуск основного скрипта main.js...");
        // Показываем загрузчик на всякий случай
        if ( loadingOverlay ) loadingOverlay.classList.remove('hidden');

        // 1. Создаем экземпляр AudioManager СРАЗУ
        if ( !window.AudioManager ) {
            console.error("Fatal: AudioManager class not found! Не удалось загрузить AudioManager.js?");
            if ( loadingOverlay ) loadingOverlay.textContent = "Ошибка загрузки звука!";
            return; // Прерываем выполнение
        }
        audioManager = new AudioManager();
        window.audioManager = audioManager; // Делаем доступным глобально
        console.log("AudioManager instance created.");
        // Загрузка звуков (init) будет вызвана позже, при первом взаимодействии

        // 2. Определяем типы башен
        const TOWER_TYPES_LOCAL = {
            'standard': { // Пушка
                type: 'standard', name: 'Пушка', cost: 50,
                range: 130, fireRate: 1.3, damage: 35,
                colorRGBA: [0.0, 0.807, 0.819, 1.0], projectileSpeed: 750,
                projectileColorRGBA: [0.678, 1.0, 0.184, 1.0], projectileBaseSize: 5,
                shootsProjectile: true, canTargetGround: true, canTargetAir: false,
                upgrades: [
                    // Улучшение ДО Уровня 2 (применяется при переходе с 0 на 1)
                    { upgradeCost: 45, deltaRange: 15, deltaFireRate: 0.2, deltaDamage: 10, deltaProjectileBaseSize: 0.5, colorRGBA: [0.1, 0.85, 0.86, 1.0] },
                    // Улучшение ДО Уровня 3 (применяется при переходе с 1 на 2)
                    { upgradeCost: 80, deltaRange: 15, deltaFireRate: 0.2, deltaDamage: 13, deltaProjectileBaseSize: 0.5, colorRGBA: [0.2, 0.9, 0.91, 1.0] }
                ]
            },
            'sniper': { // Снайпер
                type: 'sniper', name: 'Снайпер', cost: 160,
                range: 380, fireRate: 0.5, damage: 180,
                colorRGBA: [0.6, 0.1, 0.8, 1.0], projectileSpeed: 1800,
                projectileColorRGBA: [1.0, 0.0, 1.0, 1.0], projectileBaseSize: 4,
                shootsProjectile: true, canTargetGround: true, canTargetAir: true,
                validTargetingModes: ['nearest', 'strongest', 'air_priority'],
                targetingMode: 'air_priority',
                upgrades: [
                    { upgradeCost: 130, deltaRange: 40, deltaFireRate: 0.05, deltaDamage: 60 }, // До Ур. 2
                    { upgradeCost: 220, deltaRange: 40, deltaFireRate: 0.05, deltaDamage: 70 }  // До Ур. 3
                ]
            },
            'aoe': { // Бомбарда
                type: 'aoe', name: 'Бомбарда', cost: 110,
                range: 110, fireRate: 0.8, damage: 25,
                aoeRadius: 45, aoeDamage: 20,
                colorRGBA: [1.0, 0.5, 0.0, 1.0], projectileSpeed: 450,
                projectileColorRGBA: [1.0, 0.6, 0.2, 1.0], projectileBaseSize: 8,
                shootsProjectile: true, canTargetGround: true, canTargetAir: false,
                upgrades: [
                    { upgradeCost: 90, deltaRange: 10, deltaDamage: 5, deltaAoeRadius: 5, deltaAoeDamage: 5, deltaProjectileBaseSize: 1 }, // До Ур. 2
                    { upgradeCost: 150, deltaRange: 10, deltaDamage: 8, deltaAoeRadius: 5, deltaAoeDamage: 7, deltaProjectileBaseSize: 1 } // До Ур. 3
                ]
            },
            'melee': { // Шипы
                type: 'melee', name: 'Шипы', cost: 85,
                range: 45, fireRate: 2.8, damage: 50,
                colorRGBA: [0.8, 0.2, 0.2, 1.0], shootsProjectile: false,
                canTargetGround: true, canTargetAir: false,
                upgrades: [
                    { upgradeCost: 70, deltaFireRate: 0.4, deltaDamage: 15 }, // До Ур. 2
                    { upgradeCost: 110, deltaFireRate: 0.5, deltaDamage: 20 }  // До Ур. 3
                ]
            },
            'slow': { // Лед
                type: 'slow', name: 'Лёд', cost: 75,
                range: 140, fireRate: 1.1, damage: 8,
                slowFactor: 0.45, slowDuration: 1.8,
                colorRGBA: [0.4, 0.7, 1.0, 1.0], projectileSpeed: 650,
                projectileColorRGBA: [0.8, 0.9, 1.0, 0.8], projectileBaseSize: 6,
                shootsProjectile: true, canTargetGround: true, canTargetAir: true,
                upgrades: [
                    { upgradeCost: 55, deltaRange: 15, deltaSlowFactor: 0.05, deltaSlowDuration: 0.3, deltaDamage: 2 }, // До Ур. 2
                    { upgradeCost: 90, deltaRange: 15, deltaSlowFactor: 0.05, deltaSlowDuration: 0.4, deltaDamage: 2 }  // До Ур. 3
                ]
            },
            'resource': { // Ферма
                type: 'resource', name: 'Ферма', cost: 80,
                range: 0, fireRate: 0, damage: 0, resourceRate: 3.0,
                colorRGBA: [0.2, 0.8, 0.3, 1.0], shootsProjectile: false,
                canTargetGround: false, canTargetAir: false,
                upgrades: [
                    { upgradeCost: 60, deltaResourceRate: 1.2 }, // До Ур. 2
                    { upgradeCost: 90, deltaResourceRate: 1.6 }  // До Ур. 3
                ]
            },
            'buff': { // Аура
                type: 'buff', name: 'Аура', cost: 130,
                range: 0, fireRate: 0, damage: 0,
                buffRadius: 90, buffValue: 0.18,
                validBuffTypes: [window.BUFF_TYPES.DAMAGE, window.BUFF_TYPES.FIRE_RATE],
                buffType: window.BUFF_TYPES.DAMAGE,
                colorRGBA: [1.0, 1.0, 0.5, 1.0], shootsProjectile: false,
                canTargetGround: false, canTargetAir: false,
                upgrades: [
                    { upgradeCost: 100, deltaBuffRadius: 15, deltaBuffValue: 0.06 }, // До Ур. 2
                    { upgradeCost: 160, deltaBuffRadius: 15, deltaBuffValue: 0.06 }  // До Ур. 3
                ]
            }
        };
        window.TOWER_TYPES = TOWER_TYPES_LOCAL; // Экспортируем в глобальную область видимости

        // 3. Инициализируем WebGL
        const glOk = await initWebGLCore();
        if ( !glOk ) { // Если WebGL не запустился, останавливаемся
            if ( loadingOverlay ) loadingOverlay.textContent = "Ошибка инициализации WebGL!";
            return;
        }

        // 4. Настраиваем базовые обработчики событий (клики, нажатия и т.д.)
        // Передаем null вместо SDK, т.к. он еще не инициализирован
        setupEventHandlers(null);

        // 5. Инициализируем SDK Яндекс Игр
        console.log("Инициализация Yandex SDK...");
        if ( typeof YaGames === 'undefined' ) {
            // --- Сценарий: SDK не найден ---
            console.warn("SDK Яндекс Игр не найден! Запуск в режиме без SDK.");
            if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK Error";
            ysdkInstance = null; // Убедимся, что инстанса SDK нет
            playerData = {}; // Сбрасываем данные игрока

            // --- VVV Обновленная загрузка из localStorage VVV ---
            try {
                console.log("Попытка загрузки данных из localStorage (SDK не найден)...");
                const lp = localStorage.getItem('gameProgress');
                const lsl = localStorage.getItem('savedLevelPath');
                const lset = localStorage.getItem('gameSettings');
                const lut = localStorage.getItem('unlockedTowers');
                const lc = localStorage.getItem('playerCoins');
                const lu = localStorage.getItem('playerUpgrades'); // Загружаем улучшения

                if (lp) playerData.progress = JSON.parse(lp);
                if (lsl) playerData.savedLevel = lsl;
                if (lset) playerData.gameSettings = JSON.parse(lset);
                if (lc) playerData.coins = parseInt(lc, 10) || 0;
                if (lut) playerData.unlockedTowers = JSON.parse(lut);
                if (lu) playerData.upgrades = JSON.parse(lu); // Парсим улучшения

            } catch (e) { console.error("Ошибка загрузки из localStorage:", e); playerData = {}; } // Сброс при ошибке

            // --- VVV Применяем дефолты ПОСЛЕ загрузки из LS VVV ---
            playerData = initializePlayerDataDefaults(playerData);
            console.log("Данные игрока (из localStorage или дефолт):", playerData);
            // --- ^^^ ---

            loadSettings(); // Настройки грузятся из playerData или LS
            showMainMenu();
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden');

        } else {
            // --- Сценарий: SDK найден, пытаемся инициализировать ---
            try {
                ysdkInstance = await YaGames.init(); // Инициализируем SDK
                console.log('SDK Yandex Games инициализирован успешно.');
                if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK OK";
                // Перенастраиваем обработчики событий, передавая инстанс SDK
                // (для обработки событий паузы/возобновления от рекламы)
                setupEventHandlers(ysdkInstance);
                // Загружаем данные игрока из SDK
                console.log("Загрузка данных игрока из SDK...");
                try {
                    const player = await ysdkInstance.getPlayer({ scopes : false });
                    playerData = await player.getData() || {};
                    console.log("Данные из SDK получены (сырые):", JSON.stringify(playerData));

                    let dataLoadedFrom = 'SDK';

                    let loadedFromSdk = true;
                    if (!playerData || Object.keys(playerData).length === 0 || !playerData.progress || !playerData.gameSettings || !playerData.unlockedTowers || !playerData.hasOwnProperty('coins') || !playerData.upgrades ) {
                        console.log("Данные SDK неполные. Проверка localStorage...");
                        loadedFromSdk = false;
                        const lsData = {}; // Временный объект для LS
                        try {
                            // Загружаем ВСЕ из LS во временный объект
                            const lp = localStorage.getItem('gameProgress');
                            const lsl = localStorage.getItem('savedLevelPath');
                            const lset = localStorage.getItem('gameSettings');
                            const lut = localStorage.getItem('unlockedTowers');
                            const lc = localStorage.getItem('playerCoins');
                            const lu = localStorage.getItem('playerUpgrades');
                            if (lp) lsData.progress = JSON.parse(lp);
                            if (lsl) lsData.savedLevel = lsl;
                            if (lset) lsData.gameSettings = JSON.parse(lset);
                            if (lc) lsData.coins = parseInt(lc, 10) || 0;
                            if (lut) lsData.unlockedTowers = JSON.parse(lut);
                            if (lu) lsData.upgrades = JSON.parse(lu);
                            // Объединяем данные: приоритет у SDK, если поле есть, иначе берем из LS
                            playerData = { ...lsData, ...playerData };

                        } catch (e) { console.error("Ошибка localStorage при дозагрузке:", e); }
                    }
                    // --- ^^^ Конец проверки и fallback ^^^ ---

                    // --- VVV Применяем дефолты ПОСЛЕ загрузки и fallback VVV ---
                    playerData = initializePlayerDataDefaults(playerData);
                    console.log(`Финальные данные игрока (${loadedFromSdk ? 'SDK' : 'SDK+LS/Default'}):`, playerData);
                    // --- ^^^ ---

                } catch ( err ) {
                    console.error("Не удалось загрузить данные игрока из SDK:", err);
                    console.log("Попытка загрузки из localStorage (ошибка SDK)...");
                    playerData = {}; // Сбрасываем на случай частичных данных
                    // --- VVV Обновленная загрузка из localStorage при ошибке SDK VVV ---
                    try {
                        const lp = localStorage.getItem('gameProgress');
                        const lsl = localStorage.getItem('savedLevelPath');
                        const lset = localStorage.getItem('gameSettings');
                        const lut = localStorage.getItem('unlockedTowers'); // <<<=== ЗАГРУЖАЕМ БАШНИ ===>>>
                        const lc = localStorage.getItem('playerCoins'); // <<<=== ЗАГРУЖАЕМ МОНЕТЫ ===>>>
                        const lu = localStorage.getItem('playerUpgrades'); // <<<=== ЗАГРУЖАЕМ УЛУЧШЕНИЯ ===>>>

                        if (lu) playerData.upgrades = JSON.parse(lu);
                        if (lp) playerData.progress = JSON.parse(lp);
                        if (lsl) playerData.savedLevel = lsl;
                        if (lset) playerData.gameSettings = JSON.parse(lset);
                        if (lc) playerData.coins = parseInt(lc, 10) || 0; // <<<=== ПАРСИМ МОНЕТЫ ===>>>
                        if (lut) playerData.unlockedTowers = JSON.parse(lut); // <<<=== ПАРСИМ БАШНИ ===>>>

                        playerData.progress = playerData.progress || {};
                        playerData.gameSettings = playerData.gameSettings || {};
                        playerData.coins = playerData.coins || 0;
                        playerData.upgrades = playerData.upgrades || {};

                        if (!Array.isArray(playerData.unlockedTowers)) {
                            playerData.unlockedTowers = ['standard'];
                        } else if (!playerData.unlockedTowers.includes('standard')) {
                            playerData.unlockedTowers.push('standard');
                        }
                        console.log("Данные игрока загружены из localStorage (ошибка SDK):", playerData);
                    } catch (e) {
                        console.error("Ошибка localStorage при ошибке SDK:", e);
                        playerData = initializePlayerDataDefaults(playerData);
                    }
                     // --- ^^^ Конец обновленной загрузки ^^^ ---
                }
                // Загружаем настройки ПОСЛЕ загрузки данных игрока
                loadSettings();
                showMainMenu();
                if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
                // Сигнализируем SDK, что игра готова (если API доступно)
                if ( ysdkInstance?.features?.LoadingAPI?.ready ) {
                    ysdkInstance.features.LoadingAPI.ready();
                    console.log("LoadingAPI.ready() called.");
                }
            } catch ( err ) { // Критическая ошибка инициализации SDK
                console.error('Критическая ошибка инициализации SDK Yandex Games:' , err);
                if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK Error!";
                ysdkInstance = null; // Сбрасываем инстанс SDK
                // --- VVV Обновленная загрузка из localStorage при КРИТ. ошибке SDK VVV ---
                console.log("Попытка загрузки из localStorage (критическая ошибка SDK)...");
                playerData = {};
                try {
                    const lp = localStorage.getItem('gameProgress');
                    const lsl = localStorage.getItem('savedLevelPath');
                    const lset = localStorage.getItem('gameSettings');
                    const lut = localStorage.getItem('unlockedTowers'); // <<<=== ЗАГРУЖАЕМ БАШНИ ===>>>
                    const lc = localStorage.getItem('playerCoins'); // <<<=== ЗАГРУЖАЕМ МОНЕТЫ ===>>>
                    const lu = localStorage.getItem('playerUpgrades'); // <<<=== ЗАГРУЖАЕМ УЛУЧШЕНИЯ ===>>>

                    if (lu) playerData.upgrades = JSON.parse(lu);
                    if (lp) playerData.progress = JSON.parse(lp);
                    if (lsl) playerData.savedLevel = lsl;
                    if (lset) playerData.gameSettings = JSON.parse(lset);
                    if (lc) playerData.coins = parseInt(lc, 10) || 0; // <<<=== ПАРСИМ МОНЕТЫ ===>>>
                    if (lut) playerData.unlockedTowers = JSON.parse(lut); // <<<=== ПАРСИМ БАШНИ ===>>>

                    playerData.progress = playerData.progress || {};
                    playerData.gameSettings = playerData.gameSettings || {};
                    playerData.coins = playerData.coins || 0;
                    playerData.upgrades = playerData.upgrades || {};

                    if (!Array.isArray(playerData.unlockedTowers)) {
                        playerData.unlockedTowers = ['standard'];
                    } else if (!playerData.unlockedTowers.includes('standard')) {
                        playerData.unlockedTowers.push('standard');
                    }
                    console.log("Данные игрока загружены из localStorage (крит. ошибка SDK):", playerData);
                } catch (e) {
                    console.error("Ошибка localStorage при критической ошибке SDK:", e);
                    playerData = initializePlayerDataDefaults(playerData);

                }
                // --- ^^^ Конец обновленной загрузки ^^^ ---
                loadSettings();
                showMainMenu();
                if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
            }
        }
        updateCoinsDisplay();
        // Обновляем UI панели башен после всех инициализаций
        updateTowerSelectionUI();
        console.log("main.js: Инициализация завершена.");
    } // конец функции main

    // --- Обработка конца игры ---
     /**
     * Вызывается из Game.js при победе или поражении.
     * Сохраняет прогресс (при победе), проигрывает звук и показывает нужный экран.
     * @param {'win' | 'lose'} result - Результат игры.
     * @param {number} [health] - Оставшееся здоровье (только при победе).
     */
     window.handleGameEnd = async function ( result , health ) {
        console.log(`Обработка конца игры: ${result}, Здоровье: ${health}`);
        let soundToPlay = null; // Имя звука для воспроизведения
        let coinsEarned = 0; // --- VVV Добавлено для хранения награды VVV ---

        if ( result === 'win' ) {
            soundToPlay = 'level_complete'; // Звук победы

            // Пытаемся сохранить прогресс, если функция доступна и есть путь к уровню
            if ( typeof window.savePlayerProgress === 'function' && window.currentLevelPath ) {
                try {
                    // --- VVV Получаем заработанные монеты из savePlayerProgress VVV ---
                    coinsEarned = await window.savePlayerProgress(window.currentLevelPath , health);
                    console.log(`Прогресс игрока успешно сохранен. Заработано монет: ${coinsEarned}`);
                    // --- ^^^ ---
                } catch ( err ) {
                    console.error("Ошибка во время сохранения прогресса:" , err);
                    // Можно показать сообщение об ошибке сохранения, но экран победы все равно покажем
                }
            } else {
                console.warn("Функция savePlayerProgress или currentLevelPath недоступны. Прогресс не сохранен.");
            }

            // Показываем экран победы с небольшой задержкой
            // Звук проигрывается прямо перед показом экрана
            setTimeout(() => {
                if ( soundToPlay && audioManager ) {
                    audioManager.playSound(soundToPlay);
                }
                // --- VVV Передаем заработанные монеты в showWinScreen VVV ---
                showWinScreen(coinsEarned); // Показываем экран победы
                // --- ^^^ ---
            } , 300); // Задержка в миллисекундах

        } else if ( result === 'lose' ) {
            soundToPlay = 'level_failed'; // Звук поражения

            // Показываем экран поражения с небольшой задержкой
            // Звук проигрывается прямо перед показом экрана
            setTimeout(() => {
                if ( soundToPlay && audioManager ) {
                    audioManager.playSound(soundToPlay);
                }
                // Передаем 0 монет при поражении
                showLoseScreen(); // showLoseScreen не требует аргумента монет
            } , 300); // Задержка в миллисекундах

        } else { // Неизвестный результат
            console.error(`Получен неизвестный результат игры: ${result}. Возврат в главное меню.`);
            showMainMenu();
        }
    }; // Конец функции handleGameEnd

    // --- Сохранение прогресса ---
          /**
     * Сохраняет прогресс уровня (звезды, здоровье), МОНЕТЫ, РАЗБЛОКИРОВАННЫЕ БАШНИ
     * и путь к последнему запущенному уровню.
     * Пытается сохранить через SDK, при ошибке - fallback в localStorage.
     * @param {string} levelPath - Путь к пройденному уровню (или null, если просто сохраняем).
     * @param {number|null} remainingHealth - Оставшееся здоровье базы (или null).
     * @param {boolean} [forceSave=false] - Сохранить данные даже без победы (например, после покупки).
     * @returns {Promise<number>} - Промис, который разрешается с количеством ЗАРАБОТАННЫХ МОНЕТ за это прохождение (или 0).
     */
    window.savePlayerProgress = async function ( levelPath, remainingHealth, forceSave = false ) { // Добавили forceSave
        // Проверка наличия пути уровня (только если не принудительное сохранение)
        if ( !levelPath && !forceSave ) {
            console.warn("savePlayerProgress: Не передан levelPath и не указан forceSave!");
            return 0; // Нечего сохранять и не заставили
        }

        let calculatedReward = 0;
        let progressUpdated = false;
        let isFirstCompletion = false;

        // --- Расчет звезд и награды ТОЛЬКО если был levelPath и remainingHealth ---
        if ( levelPath && remainingHealth !== null ) {
            const levelConfig = window.availableLevels.find(l => l.path === levelPath);
            const baseReward = levelConfig?.baseReward || 0;
            const stars = calculateStars(remainingHealth);
            console.log(`Уровень ${levelPath} пройден. Здоровье: ${remainingHealth} (${stars} звезды). Базовая награда: ${baseReward}`);

            playerData.progress = playerData.progress || {};
            const existingResult = playerData.progress[ levelPath ];
            isFirstCompletion = !existingResult || existingResult.stars < 1;

            if ( !existingResult || stars > existingResult.stars || ( stars === existingResult.stars && remainingHealth > ( existingResult.maxHealth || 0 ) ) ) {
                playerData.progress[ levelPath ] = { stars : stars , maxHealth : remainingHealth };
                progressUpdated = true;
                console.log(`Локальный объект прогресса для уровня ${levelPath} обновлен (Звезды: ${stars}).`);
            } else {
                console.log(`Локальный объект прогресса для уровня ${levelPath} НЕ обновлен (результат не лучше).`);
            }

            if (stars > 0) {
                if (isFirstCompletion && progressUpdated) {
                    calculatedReward = baseReward;
                    console.log(`Награда за ПЕРВОЕ прохождение: ${calculatedReward}`);
                } else {
                    calculatedReward = Math.floor(baseReward * 0.33);
                    console.log(`Награда за ПОВТОРНОЕ прохождение: ${calculatedReward} (33% от ${baseReward})`);
                }
                // Добавляем награду ТОЛЬКО если она была рассчитана (т.е. при прохождении уровня)
                playerData.coins = (playerData.coins || 0) + calculatedReward;
                console.log(`Общий счет монет после награды: ${playerData.coins}`);
            } else {
                console.log("Награда не начислена (0 звезд).");
            }
        }
        // --- Конец расчета награды ---

        // --- Гарантируем наличие базовой структуры playerData ---
        playerData.progress = playerData.progress || {};
        playerData.coins = playerData.coins || 0;
        if (!Array.isArray(playerData.unlockedTowers)) {
            playerData.unlockedTowers = ['standard'];
        } else if (!playerData.unlockedTowers.includes('standard')) {
            playerData.unlockedTowers.push('standard');
        }
        playerData.upgrades = playerData.upgrades || {}; // <<<=== Инициализация улучшений ===>>>

        // Формируем данные для сохранения
        const progressDataToSave = playerData.progress;
        const lastPlayedLevelToSave = levelPath ? levelPath : playerData.savedLevel;
        const coinsToSave = playerData.coins;
        const unlockedTowersToSave = playerData.unlockedTowers;
        const upgradesToSave = playerData.upgrades; // <<<=== Данные улучшений ===>>>

        let savedTo = '';


        // --- Попытка сохранения через SDK ---
        if ( ysdkInstance ) { // Если SDK инициализирован
            try {
                console.log("savePlayerProgress: Попытка сохранения через SDK...");
                const player = await ysdkInstance.getPlayer({ scopes : false }); // Получаем объект игрока
                let sdkPlayerData = await player.getData() || {}; // Получаем текущие данные из SDK
                // Обновляем ВСЕ поля в данных SDK
                sdkPlayerData.progress = progressDataToSave;
                sdkPlayerData.savedLevel = lastPlayedLevelToSave;
                sdkPlayerData.coins = coinsToSave;
                sdkPlayerData.unlockedTowers = unlockedTowersToSave; // <<<=== СОХРАНЯЕМ БАШНИ ===>>>
                sdkPlayerData.upgrades = upgradesToSave;
                // Сохраняем обновленные данные обратно в SDK (с перезаписью)
                await player.setData(sdkPlayerData , true);
                // Если сохранение в SDK успешно, обновляем нашу локальную копию playerData
                playerData = sdkPlayerData;
                savedTo = 'Yandex SDK';
                console.log("Прогресс, монеты и башни успешно сохранены в Yandex SDK.");
            } catch ( sdkError ) { // Если произошла ошибка при сохранении в SDK
                // --- VVV Вот добавленный лог для отладки ошибки SDK VVV ---
                console.error("savePlayerProgress: Ошибка сохранения в SDK (ожидаемо при локальном тесте):" , sdkError);
                // --- ^^^ ---
                // --- Попытка сохранения в localStorage как fallback ---
                if ( window.localStorage ) { // Проверяем, доступен ли localStorage
                    try {
                        console.log("savePlayerProgress: Сохранение в localStorage (fallback)...");
                        // Сохраняем прогресс и последний уровень в localStorage
                        localStorage.setItem('gameProgress' , JSON.stringify(progressDataToSave));
                        if ( lastPlayedLevelToSave ) {
                            localStorage.setItem('savedLevelPath' , lastPlayedLevelToSave);
                        } else {
                            localStorage.removeItem('savedLevelPath'); // Удаляем, если путь невалиден
                        }
                        localStorage.setItem('playerCoins', coinsToSave.toString()); // <-- Сохраняем монеты в localStorage
                        localStorage.setItem('unlockedTowers', JSON.stringify(unlockedTowersToSave)); // <<<=== СОХРАНЯЕМ БАШНИ ===>>>
                        localStorage.setItem('playerUpgrades', JSON.stringify(upgradesToSave));
                        // Обновляем локальную копию playerData, т.к. SDK не сработал
                        playerData = { ...playerData, progress: progressDataToSave, savedLevel: lastPlayedLevelToSave, coins: coinsToSave, unlockedTowers: unlockedTowersToSave, upgrades: upgradesToSave };
                        savedTo = 'localStorage (SDK fallback)';
                        console.log(`Прогресс и монеты сохранены в ${savedTo}.`);
                    } catch ( lsError ) { // Ошибка сохранения в localStorage
                        console.error("savePlayerProgress: Ошибка сохранения в localStorage (fallback):" , lsError);
                        // Не удалось сохранить никуда
                    }
                } else { // localStorage недоступен
                    console.warn("savePlayerProgress: localStorage недоступен, сохранение (fallback) невозможно.");
                }
            }
        } else { // Если SDK не был инициализирован
            console.warn("savePlayerProgress: SDK не инициализирован. Сохранение в localStorage.");
            if ( window.localStorage ) { // Проверяем доступность localStorage
                try {
                    console.log("savePlayerProgress: Сохранение в localStorage (SDK недоступен)...");
                    localStorage.setItem('gameProgress' , JSON.stringify(progressDataToSave));
                    if ( lastPlayedLevelToSave ) localStorage.setItem('savedLevelPath' , lastPlayedLevelToSave); else localStorage.removeItem('savedLevelPath');
                    localStorage.setItem('playerCoins', coinsToSave.toString()); // <-- Сохраняем монеты
                    localStorage.setItem('unlockedTowers', JSON.stringify(unlockedTowersToSave)); // <<<=== СОХРАНЯЕМ БАШНИ ===>>>
                    localStorage.setItem('playerUpgrades', JSON.stringify(upgradesToSave));
                    // Обновляем локальную копию playerData
                    playerData = { ...playerData, progress: progressDataToSave, savedLevel: lastPlayedLevelToSave, coins: coinsToSave, unlockedTowers: unlockedTowersToSave, upgrades: upgradesToSave };
                    savedTo = 'localStorage (SDK unavailable)';
                    console.log(`Прогресс и монеты сохранены в ${savedTo}.`);
                } catch ( lsError ) { // Ошибка сохранения в localStorage
                    console.error("savePlayerProgress: Ошибка сохранения в localStorage (SDK недоступен):" , lsError);
                }
            } else { // localStorage недоступен
                console.warn("savePlayerProgress: localStorage недоступен, сохранение невозможно.");
            }
        }

        // Сообщение, если сохранить не удалось никуда
        if ( !savedTo ) {
            console.warn("savePlayerProgress: Не удалось сохранить прогресс и монеты ни в SDK, ни в localStorage.");
            // Обновляем локальную копию playerData в любом случае,
            // чтобы игра работала с актуальными данными текущей сессии
            playerData.progress = progressDataToSave;
            playerData.savedLevel = lastPlayedLevelToSave;
            playerData.coins = coinsToSave;
            playerData.unlockedTowers = unlockedTowersToSave;
        }

        // Возвращаем количество заработанных монет для отображения на экране победы
        return calculatedReward;
    }

    /** Рассчитывает количество звезд. */
    function calculateStars ( health ) {
        if ( health <= 0 ) return 0;
        if ( health >= 15 ) return 3;
        if ( health >= 10 ) return 2;
        return 1;
    }

    /** Вспомогательная функция для имени уровня. */
    function getLevelName ( path ) {
        const lInfo = window.availableLevels.find(l => l.path === path);
        return lInfo?.name || path?.split('/').pop() || 'Неизвестный';
    }

    // --- Запуск ---
    if ( document.readyState === 'loading' ) document.addEventListener('DOMContentLoaded' , main);
    else main();

} )(); // Конец IIFE