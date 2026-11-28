// js/mouse.js
(function() {
    // Конфигурация АНИМАЦИИ КАДРОВ (одинакова для всех спрайтов мышей)
    const ANIMATION_CONFIG = {
        frameWidth: 400,       // Ширина одного кадра
        frameHeight: 400,      // Высота одного кадра
        framesPerDirection: 4, // Кадров в анимации
        fps: 10,               // Скорость анимации
        // Размеры ЛИСТА СПРАЙТОВ (предполагаем, что ВСЕ листы имеют такой размер)
        sheetWidth: 1600,
        sheetHeight: 1200,
        directions: { 'left': 0, 'down': 1, 'up': 2 } // Строки для направлений
    };
    const TIME_PER_FRAME = 1.0 / ANIMATION_CONFIG.fps;

    console.log("Loading Mouse class (WebGL version - Multi-Type & Sprite Support)...");

    class Mouse {
        /**
         * Создает экземпляр врага (мышь).
         * @param {string} type - Тип мыши ('standard', 'armored', 'scout', 'flying').
         * @param {object} config - Конфигурация для этого типа { health, speed, reward, sizeFactor, isFlying }.
         * @param {Array<object>} relativePath - Массив точек пути {x, y} (0-1).
         * @param {number} mapWidthPx - Ширина карты в МИРОВЫХ единицах.
         * @param {number} mapHeightPx - Высота карты в МИРОВЫХ единицах.
         * @param {WebGLTexture} texture - КОНКРЕТНАЯ WebGL текстура для этого типа мыши.
         * @param {number} textureWidth - Ширина этой текстуры (ожидается = ANIMATION_CONFIG.sheetWidth).
         * @param {number} textureHeight - Высота этой текстуры (ожидается = ANIMATION_CONFIG.sheetHeight).
         * @param {number} baseWorldDisplaySize - Базовый размер для 'standard' типа.
         */
        constructor(type, config, relativePath, mapWidthPx, mapHeightPx, texture, textureWidth, textureHeight, baseWorldDisplaySize = 50) {
            this.type = type || 'standard';
            if (!config) {
                console.error(`Mouse Constructor: Missing config for type ${this.type}!`);
                this.isActive = false; return;
            }
            if (!relativePath || relativePath.length === 0) {
                console.error(`Mouse Constructor (${this.type}): Relative path is empty or invalid!`);
                this.isActive = false; return;
            }
            if (!texture) {
                console.error(`Mouse Constructor (${this.type}): Missing texture!`);
                this.isActive = false; return;
            }

            // Применение конфигурации типа
            this.speed = config.speed || 50;
            this.health = config.health || 100;
            this.maxHealth = config.health || 100;
            this.reward = config.reward || 5;
            const sizeFactor = config.sizeFactor || 1.0;
            this.isFlying = config.isFlying || false;

            this.relativePath = relativePath;
            this.worldDisplaySize = baseWorldDisplaySize * sizeFactor;

            // Визуальные и Анимация
            this.spriteSheet = texture;
            this.spriteSheetWidth = textureWidth;
            this.spriteSheetHeight = textureHeight;
            this.animConfig = ANIMATION_CONFIG;
            this.currentFrame = 0;
            this.currentDirection = 'down';
            this.animationTimer = 0;
            this.flipHorizontal = false;
            this.flipVertical = false;

            // Состояние
            this.isIceSlowed = false;
            this.iceSlowTimer = 0;

            this.pathIndex = 0;
            this.isActive = true;
            this.worldX = 0; this.worldY = 0;
            this.targetX = 0; this.targetY = 0;
            this.justDied = false; this.reachedEnd = false;
            this.speedMultiplier = 1.0; this.slowTimer = 0;

            // Начальное позиционирование и цель
            if (mapWidthPx > 0 && mapHeightPx > 0 && this.relativePath.length > 0) {
                this.teleportToPathIndex(0, mapWidthPx, mapHeightPx);
                this.pathIndex = 1;
                const endPointRel = this.relativePath[this.relativePath.length - 1];
                this.targetX = endPointRel.x * mapWidthPx;
                this.targetY = endPointRel.y * mapHeightPx;

                if (this.isFlying) {
                    this.updateAnimationDirection(this.targetX - this.worldX, this.targetY - this.worldY);
                } else if (this.relativePath.length > 1) {
                    const nextPointRel = this.relativePath[1];
                    this.updateAnimationDirection((nextPointRel.x * mapWidthPx) - this.worldX, (nextPointRel.y * mapHeightPx) - this.worldY);
                } else {
                    this.updateAnimationDirection(0, 1);
                }
            } else {
                console.error(`Mouse Constructor (${this.type}): Invalid map dimensions or empty path!`);
                this.isActive = false;
            }

            // Проверка совпадения реальных размеров с конфигом
            if (this.spriteSheetWidth !== this.animConfig.sheetWidth || this.spriteSheetHeight !== this.animConfig.sheetHeight) {
                console.warn(`Mouse Constructor (${this.type}): Actual texture dimensions (${this.spriteSheetWidth}x${this.spriteSheetHeight}) differ from ANIMATION_CONFIG (${this.animConfig.sheetWidth}x${this.animConfig.sheetHeight}). UV calculations might be based on config.`);
            }
            // console.log(`Mouse (${this.type}) created. HP: ${this.health}, Speed: ${this.speed}, Size: ${this.worldDisplaySize.toFixed(1)}, Flying: ${this.isFlying}`); // Можно раскомментировать для отладки
        }

        /**
         * Рассчитывает UV-смещение и масштаб. Использует РЕАЛЬНЫЕ размеры текстуры.
         */
        getUvOffsetScale() {
            const { frameWidth, frameHeight, framesPerDirection, directions } = this.animConfig;
            const sheetWidth = this.spriteSheetWidth;
            const sheetHeight = this.spriteSheetHeight;

            if (!sheetWidth || !sheetHeight || sheetWidth <= 0 || sheetHeight <= 0) {
                console.error(`Mouse (${this.type}).getUvOffsetScale: Invalid sheet dimensions (${sheetWidth}x${sheetHeight}).`);
                return null;
            }

            let directionRow = directions[this.currentDirection];
            if (directionRow === undefined) {
                console.warn(`Mouse.getUvOffsetScale: No row defined for direction '${this.currentDirection}'. Using row 0.`);
                directionRow = 0;
            }

            const frameIndex = this.currentFrame % framesPerDirection;
            const frameX = frameIndex;
            const frameY = directionRow;

            const uMin = (frameX * frameWidth) / sheetWidth;
            const vMin = (frameY * frameHeight) / sheetHeight;
            const uScale = frameWidth / sheetWidth;
            const vScale = frameHeight / sheetHeight;

            if (uMin < 0 || vMin < 0 || uMin + uScale > 1.001 || vMin + vScale > 1.001) {
                console.warn(`Mouse (${this.type}) UV calculation issue: Offset[${uMin.toFixed(3)}, ${vMin.toFixed(3)}], Scale=[${uScale.toFixed(3)}, ${vScale.toFixed(3)}] for sheet ${sheetWidth}x${sheetHeight}`);
            }

            return { offset: [uMin, vMin], scale: [uScale, vScale] };
        }

        /**
         * Перемещает мышь точно в указанную точку пути (используя МИРОВЫЕ координаты).
         */
        teleportToPathIndex(index, mapWidthPx, mapHeightPx) {
            if (index < 0 || index >= this.relativePath.length || !mapWidthPx || !mapHeightPx || mapWidthPx <= 0 || mapHeightPx <= 0) {
                console.warn(`Mouse.teleportToPathIndex: Invalid index (${index}) or map dimensions (${mapWidthPx}x${mapHeightPx}).`);
                return;
            }
            const pointRel = this.relativePath[index];
            this.worldX = pointRel.x * mapWidthPx;
            this.worldY = pointRel.y * mapHeightPx;
            // if (index === 0) { console.log(`...`); } // Лог для отладки
        }

        /**
         * Обновляет состояние мыши (движение, эффекты, анимация).
         */
        update(deltaTime, mapWidthPx, mapHeightPx) {
            if (!this.isActive || !mapWidthPx || !mapHeightPx || mapWidthPx <= 0 || mapHeightPx <= 0 || deltaTime <= 0) {
                return;
            }

            // Обновление общего замедления/стана
            if (this.slowTimer > 0) {
                this.slowTimer -= deltaTime;
                if (this.slowTimer <= 0) {
                    this.speedMultiplier = 1.0; // Сброс общего замедления
                    this.slowTimer = 0;
                }
            }

            // --- VVV Обновление ледяного замедления VVV ---
            if (this.iceSlowTimer > 0) {
                this.iceSlowTimer -= deltaTime;
                if (this.iceSlowTimer <= 0) {
                    this.isIceSlowed = false; // Снимаем флаг синего оттенка
                    this.iceSlowTimer = 0;
                }
            }
            // --- ^^^ ---
            const currentSpeed = this.speed * this.speedMultiplier;

            let targetWorldX, targetWorldY;
            // Определение цели
            if (this.isFlying) {
                targetWorldX = this.targetX; targetWorldY = this.targetY;
            } else {
                if (this.pathIndex >= this.relativePath.length) {
                    if(!this.reachedEnd) { this.isActive = false; this.reachedEnd = true; }
                    return;
                }
                const targetPointRel = this.relativePath[this.pathIndex];
                targetWorldX = targetPointRel.x * mapWidthPx; targetWorldY = targetPointRel.y * mapHeightPx;
            }

            // Расчет движения
            const dx = targetWorldX - this.worldX; const dy = targetWorldY - this.worldY;
            const distanceToTargetSq = dx * dx + dy * dy;
            const moveDistance = currentSpeed * deltaTime; const moveDistanceSq = moveDistance * moveDistance;

            // Перемещение и обновление pathIndex/направления
            if (moveDistanceSq >= distanceToTargetSq || distanceToTargetSq < 0.01) {
                this.worldX = targetWorldX; this.worldY = targetWorldY;
                if (this.isFlying) {
                    this.isActive = false; this.reachedEnd = true;
                } else {
                    this.pathIndex++;
                    if (this.pathIndex >= this.relativePath.length) {
                        this.isActive = false; this.reachedEnd = true;
                    } else {
                        const nextTargetRel = this.relativePath[this.pathIndex];
                        this.updateAnimationDirection((nextTargetRel.x * mapWidthPx) - this.worldX, (nextTargetRel.y * mapHeightPx) - this.worldY);
                    }
                }
            } else {
                const distanceToTarget = Math.sqrt(distanceToTargetSq);
                const movedX = (dx / distanceToTarget) * moveDistance;
                const movedY = (dy / distanceToTarget) * moveDistance;
                this.worldX += movedX; this.worldY += movedY;
                this.updateAnimationDirection(movedX, movedY);
            }

            // Обновление Анимации
            this.animationTimer += deltaTime;
            if (this.animationTimer >= TIME_PER_FRAME) {
                this.animationTimer -= TIME_PER_FRAME;
                this.currentFrame = (this.currentFrame + 1) % this.animConfig.framesPerDirection;
            }
        }

        /**
         * Определяет направление анимации на основе вектора движения (dx, dy).
         * Обновляет this.currentDirection и this.flipHorizontal.
         */
        updateAnimationDirection(dx, dy) {
            const absDx = Math.abs(dx); const absDy = Math.abs(dy);
            const prevDirection = this.currentDirection; const prevFlipH = this.flipHorizontal;
            let newDirection = prevDirection; let newFlipH = false; const newFlipV = false;
            const tolerance = 0.1;

            if (absDx > absDy && absDx > tolerance) { // Горизонтальное
                newDirection = 'left'; newFlipH = (dx > 0);
            } else if (absDy > tolerance) { // Вертикальное
                newDirection = (dy > 0) ? 'down' : 'up'; newFlipH = false;
            } else { return; } // Нет движения

            this.currentDirection = newDirection; this.flipHorizontal = newFlipH; this.flipVertical = newFlipV;
            if (this.currentDirection !== prevDirection || this.flipHorizontal !== prevFlipH) {
                this.currentFrame = 0; this.animationTimer = 0;
            }
        }

        /**
         * Уменьшает здоровье мыши и применяет эффекты.
         * @param {number} amount - Урон.
         * @param {number} [slowFactor=0] - Фактор замедления.
         * @param {number} [slowDuration=0] - Длительность замедления.
         * @param {number} [stunFactor=0] - Фактор стана.
         * @param {number} [stunDuration=0] - Длительность стана.
         * @param {boolean} [isIceEffect=false] - Флаг, является ли это ледяным эффектом. // <<< НОВЫЙ ПАРАМЕТР
         */
        takeDamage(amount, slowFactor = 0, slowDuration = 0, stunFactor = 0, stunDuration = 0, isIceEffect = false) {
            if (!this.isActive) return;
            this.health -= amount;
            if (this.health <= 0) {
                this.health = 0; this.isActive = false; this.justDied = true;
                this.speedMultiplier = 1.0; this.slowTimer = 0;
                this.isIceSlowed = false; this.iceSlowTimer = 0; // Сброс при смерти
                return;
            }

            let appliedEffectDuration = 0; // Какая длительность была применена
            let appliedSpeedMultiplier = 1.0; // Какой множитель был применен

            // Приоритет у стана
            if (stunFactor > 0 && stunDuration > 0) {
                const stunMultiplier = 1.0 - stunFactor;
                if (stunMultiplier < this.speedMultiplier || stunDuration > this.slowTimer) {
                    appliedSpeedMultiplier = stunMultiplier;
                    appliedEffectDuration = stunDuration;
                }
            }

            // Применяем замедление, если стан не применился или слабее/короче
            if (slowFactor > 0 && slowDuration > 0) {
                const slowMultiplier = 1.0 - slowFactor;
                // Применяем, если оно сильнее или дольше текущего ПРИМЕНЯЕМОГО эффекта (или текущего состояния, если эффект не применился)
                const currentEffectiveMultiplier = appliedEffectDuration > 0 ? appliedSpeedMultiplier : this.speedMultiplier;
                const currentEffectiveDuration = appliedEffectDuration > 0 ? appliedEffectDuration : this.slowTimer;

                if (slowMultiplier < currentEffectiveMultiplier || slowDuration > currentEffectiveDuration) {
                    // Берем лучший из стана и замедления
                    if (appliedEffectDuration <= 0 || slowMultiplier < appliedSpeedMultiplier || slowDuration > appliedEffectDuration) {
                        appliedSpeedMultiplier = slowMultiplier;
                        appliedEffectDuration = slowDuration;
                    }
                }
            }

            // Если какой-либо эффект был выбран для применения
            if (appliedEffectDuration > 0) {
                this.speedMultiplier = appliedSpeedMultiplier;
                this.slowTimer = appliedEffectDuration; // Обновляем ОБЩИЙ таймер
                // console.log(`Effect applied: Mult=${this.speedMultiplier.toFixed(2)}, Dur=${this.slowTimer.toFixed(1)}`);

                // --- VVV Обновляем флаг и таймер ледяного эффекта VVV ---
                if (isIceEffect && slowFactor > 0) { // Устанавливаем, только если это лед и есть замедление
                    this.isIceSlowed = true;
                    // Используем длительность замедления для таймера льда
                    this.iceSlowTimer = Math.max(this.iceSlowTimer, slowDuration);
                    // <<< ДОБАВЬ ЭТОТ ЛОГ >>>
                    console.log(`%cMouse ${this.type}: ICE effect activated! isIceSlowed=${this.isIceSlowed}, Timer=${this.iceSlowTimer.toFixed(1)}`, 'color: cyan; font-weight: bold;');
                    // <<< КОНЕЦ ЛОГА >>>
                }
                // --- ^^^ ---
            }
        } // Конец takeDamage

        // Геттеры
        get x() { return this.worldX; }
        get y() { return this.worldY; }
        get shouldApplyTint() { return this.isIceSlowed; }
        get shouldFlipHorizontal() { return this.flipHorizontal; }
        get shouldFlipVertical() { return this.flipVertical; }
        getDisplaySize() { return this.worldDisplaySize; }

    } // Конец класса Mouse

    window.Mouse = Mouse;
    console.log("Mouse class loaded (WebGL version - Multi-Type & Sprite Support).");
})();