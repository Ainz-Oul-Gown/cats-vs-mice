// js/path.js
(function() {

    console.log("Loading relative path data...");

    // Опорная (базовая) ширина, относительно которой заданы координаты и толщина
    const basePathWidth = 1000;
    // Опорная (базовая) толщина линии
    const baseLineWidth = 30;
    const baseCenterLineWidth = 2; // Толщина центральной линии

    // Определяем точки пути в ОТНОСИТЕЛЬНЫХ координатах (0 до 1)
    // Представим, что наш базовый холст 1000x600 (примерно 16:9)
    // Координаты (x, y) теперь - доли от ширины и высоты соответственно.
    const relativePathPoints = [
        // Старт за левой границей
        { x: -50 / basePathWidth, y: 400 / 600 },   // x: -0.05, y: 0.5
        // Горизонтальный участок до первого поворота
        { x: 200 / basePathWidth, y: 400 / 600 },   // x: 0.2,  y: 0.5
        // Вертикальный участок вверх
        { x: 200 / basePathWidth, y: 100 / 600 },   // x: 0.2,  y: 0.1667
        // Горизонтальный участок вправо
        { x: 800 / basePathWidth, y: 100 / 600 },   // x: 0.8,  y: 0.1667
        // Вертикальный участок вниз
        { x: 800 / basePathWidth, y: 500 / 600 },   // x: 0.8,  y: 0.8333
        // Горизонтальный участок к выходу за правую границу
        { x: 1050 / basePathWidth, y: 500 / 600 }  // x: 1.05, y: 0.8333
    ];

    // Делаем данные доступными глобально
    window.gamePathData = {
        points: relativePathPoints,
        baseWidth: basePathWidth,
        baseLineWidth: baseLineWidth,
        baseCenterLineWidth: baseCenterLineWidth
    };

    console.log("Relative path data loaded:", window.gamePathData.points.length, "points");

})();