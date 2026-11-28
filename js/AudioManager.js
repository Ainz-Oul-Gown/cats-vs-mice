// js/AudioManager.js
(function() { // Используем IIFE для изоляции кода
    console.log("Loading AudioManager class...");

    class AudioManager {
        constructor() {
            this.audioContext = null; // Контекст Web Audio API
            this.masterGain = null;   // Узел для общей громкости
            this.sfxGain = null;      // Узел для громкости эффектов (SFX)
            // Музыку пока не делаем, но можно добавить musicGain позже

            this.soundBuffers = {}; // Кэш для загруженных звуков { name: AudioBuffer }
            this.soundConfigs = {}; // Конфигурация звуков { name: { path: '...' } }
            this.isReady = false;     // Готов ли менеджер к работе
            this.isLoading = false;   // Идет ли загрузка звуков
            this.isMuted = false;     // Общее состояние Mute
            this.savedMasterVolume = 1.0; // Для восстановления громкости после Mute
            this.savedSfxVolume = 1.0;    // Громкость SFX для восстановления
        }

        /**
         * Инициализирует AudioManager.
         * Создает AudioContext (если возможно) и начинает загрузку звуков.
         * @param {object} soundConfigs - Объект с конфигурацией звуков { soundName: { path: 'path/to/sound.mp3' }, ... }
         * @returns {Promise<void>} - Промис, который разрешается после загрузки всех звуков.
         */
        async init(soundConfigs) {
            // --- VVV Добавлены подробные логи ---
            console.log(`AudioManager: init() called. Current state: isReady=${this.isReady}, isLoading=${this.isLoading}`);
            if (this.isReady || this.isLoading) {
                console.log("AudioManager: init() aborted (already ready or loading).");
                return;
            }
            console.log("AudioManager: init() starting...");
            this.isLoading = true;
            this.soundConfigs = soundConfigs || {};

            // Пытаемся создать AudioContext
            if (!this._createContextIfNeeded()) {
                this.isLoading = false;
                console.error("AudioManager: init() failed - Could not initialize AudioContext.");
                return; // Выходим, если контекст не создан
            }
            console.log(`AudioManager: init() - AudioContext state after creation/check: ${this.audioContext?.state}`);

            console.log("AudioManager: init() - Starting sound loading...");
            try {
                // Передаем this.audioContext явно, чтобы убедиться, что он есть
                await this._loadSounds(this.audioContext);
                this.isReady = true; // Ставим флаг ГОТОВНОСТИ только после успешной загрузки
                console.log("AudioManager: init() finished successfully. Ready. Sounds loaded:", Object.keys(this.soundBuffers).length);
            } catch (error) {
                 // Ошибка уже должна была быть залогирована в _loadSounds/_loadSound
                console.error("AudioManager: init() finished with error during sound loading.", error);
                 this.isReady = false; // Убедимся, что флаг готовности снят при ошибке
            } finally {
                this.isLoading = false; // Снимаем флаг загрузки в любом случае
                console.log(`AudioManager: init() final state: isReady=${this.isReady}, isLoading=${this.isLoading}`);
            }
            // --- ^^^ ---
        }

        /**
         * Пытается создать AudioContext и основные узлы Gain.
         * Вызывается из init() или playSound() (если контекст был закрыт).
         * @returns {boolean} - true, если контекст успешно создан или уже был, иначе false.
         */
        _createContextIfNeeded() {
            // Если контекст уже есть и работает, выходим
            if (this.audioContext && this.audioContext.state === 'running') {
                // console.log("AudioManager: _createContextIfNeeded - Context already running."); // Можно раскомментировать для детальной отладки
                return true;
            }
            // Если контекст есть, но 'suspended', попытаемся возобновить его позже
            if (this.audioContext && this.audioContext.state === 'suspended') {
                 console.log("AudioManager: _createContextIfNeeded - Context is suspended, will try to resume on interaction.");
                 // Не создаем заново, просто возвращаем true, т.к. контекст существует
                 return true;
            }
             // Если контекст 'closed' или его нет, создаем новый
            if (!this.audioContext || this.audioContext.state === 'closed') {
                try {
                    console.log("AudioManager: _createContextIfNeeded - Attempting to create NEW AudioContext...");
                    window.AudioContext = window.AudioContext || window.webkitAudioContext;
                    if (!window.AudioContext) {
                        console.error("AudioManager: _createContextIfNeeded - Web Audio API is not supported.");
                        return false;
                    }
                    this.audioContext = new AudioContext();
                    console.log(`AudioManager: _createContextIfNeeded - AudioContext created. Initial state: ${this.audioContext.state}`);

                    // Создаем и соединяем узлы громкости
                    this.masterGain = this.audioContext.createGain();
                    this.sfxGain = this.audioContext.createGain();
                    this.sfxGain.connect(this.masterGain);
                    this.masterGain.connect(this.audioContext.destination);

                    // Применяем сохраненные или дефолтные значения громкости
                    // Устанавливаем громкость masterGain в 0 если isMuted=true, иначе в savedMasterVolume
                    this.masterGain.gain.value = this.isMuted ? 0 : this.savedMasterVolume;
                    // Громкость SFX не зависит от Mute напрямую, берем сохраненное значение
                    this.sfxGain.gain.value = this.savedSfxVolume;

                    console.log(`AudioManager: _createContextIfNeeded - Gain nodes created and connected. MasterGain=${this.masterGain.gain.value.toFixed(2)}, SfxGain=${this.sfxGain.gain.value.toFixed(2)}`);
                    return true;

                } catch (error) {
                    console.error("AudioManager: _createContextIfNeeded - Error creating AudioContext:", error);
                    this.audioContext = null;
                    this.masterGain = null;
                    this.sfxGain = null;
                    return false;
                }
            }
            // Возвращаем true, если состояние 'suspended' (уже проверили выше)
             console.log("AudioManager: _createContextIfNeeded - Context exists but is not 'running' or 'closed' (likely 'suspended'). Returning true.");
             return true;
        }

        /**
         * Асинхронно загружает все звуки, указанные в soundConfigs.
         * @param {AudioContext} audioCtx - Активный аудио контекст.
         * @private
         */
        async _loadSounds(audioCtx) { // <--- Принимаем контекст как аргумент
             // --- VVV Добавлены логи ---
             console.log("AudioManager: _loadSounds() started.");
            if (!audioCtx) { // <--- Проверяем переданный контекст
                console.error("AudioManager: _loadSounds() aborted - AudioContext is not available.");
                throw new Error("AudioContext is not available for loading sounds.");
            }
            const promises = [];
            let soundsToLoadCount = 0; // Счетчик для лога
            for (const name in this.soundConfigs) {
                const config = this.soundConfigs[name];
                if (config && config.path) { // Проверяем наличие пути
                    // Загружаем, только если еще не загружен
                    if (!this.soundBuffers[name]) {
                         console.log(`AudioManager: _loadSounds() - Adding sound "${name}" to loading queue from path: ${config.path}`);
                        promises.push(this._loadSound(name, config.path, audioCtx)); // <--- Передаем контекст дальше
                        soundsToLoadCount++;
                    } else {
                         console.log(`AudioManager: _loadSounds() - Sound "${name}" already loaded, skipping.`);
                    }
                } else {
                    console.warn(`AudioManager: _loadSounds() - Invalid config for sound "${name}". Skipping.`);
                }
            }

            if (soundsToLoadCount === 0) {
                 console.log("AudioManager: _loadSounds() - No new sounds to load.");
                 return; // Выходим, если загружать нечего
            }

            console.log(`AudioManager: _loadSounds() - Waiting for ${soundsToLoadCount} sounds to load...`);
            // Ждем завершения загрузки всех звуков
            await Promise.all(promises);
            console.log("AudioManager: _loadSounds() finished.");
             // --- ^^^ ---
        }

        /**
         * Асинхронно загружает и декодирует один звуковой файл.
         * @param {string} name - Имя звука (ключ).
         * @param {string} path - Путь к файлу.
         * @param {AudioContext} audioCtx - Активный аудио контекст.
         * @private
         */
        async _loadSound(name, path, audioCtx) { // <--- Принимаем контекст
             // --- VVV Добавлены логи ---
             console.log(`AudioManager: _loadSound() - Attempting to load "${name}" from ${path}`);
            if (!audioCtx) { // <--- Проверяем переданный контекст
                console.error(`AudioManager: _loadSound() - Cannot load "${name}", AudioContext unavailable.`);
                // Выбрасываем ошибку, чтобы Promise.all в _loadSounds её поймал
                throw new Error(`Cannot load "${name}", AudioContext unavailable.`);
            }

            try {
                console.log(`AudioManager: _loadSound() - Fetching "${path}"...`);
                const response = await fetch(path);
                console.log(`AudioManager: _loadSound() - Fetch status for "${path}": ${response.status}`);
                // Проверяем статус ответа
                if (!response.ok) {
                    // Выводим более детальную ошибку HTTP
                    throw new Error(`HTTP error! Status: ${response.status} ${response.statusText} for ${path}`);
                }
                const arrayBuffer = await response.arrayBuffer();
                console.log(`AudioManager: _loadSound() - Decoding audio data for "${name}" (Size: ${arrayBuffer.byteLength} bytes)...`);

                // Декодируем аудио данные с помощью переданного контекста
                const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

                this.soundBuffers[name] = audioBuffer; // Сохраняем буфер в кэш
                console.log(`AudioManager: _loadSound() - Sound "${name}" loaded and decoded successfully.`);

            } catch (error) {
                // Логируем ошибку и перевыбрасываем её, чтобы Promise.all знал о проблеме
                console.error(`AudioManager: _loadSound() - Error loading or decoding sound "${name}" from ${path}:`, error);
                throw error;
            }
            // --- ^^^ ---
        }


        /**
         * Воспроизводит загруженный звук по его имени.
         * @param {string} name - Имя звука (ключ из soundConfigs).
         */
        playSound(name) {
            console.log(`AudioManager: playSound("${name}") requested.`); // Лог запроса

            // 0. Пытаемся возобновить контекст, если он 'suspended'
            this.resumeContext();

            // 1. Проверяем, работает ли контекст ПОСЛЕ попытки возобновления
            if (!this.audioContext || this.audioContext.state !== 'running') {
                console.warn(`AudioManager: Cannot play "${name}", AudioContext not running (State: ${this.audioContext?.state}). Needs user interaction?`);
                return;
            }

            // 2. Проверяем, готов ли менеджер (звуки загружены?)
            if (!this.isReady) {
                console.warn(`AudioManager: Cannot play "${name}", AudioManager is not ready yet (still loading or failed?).`);
                return;
            }

            // 3. Получаем буфер звука
            const buffer = this.soundBuffers[name];
            if (!buffer) {
                console.warn(`AudioManager: Sound buffer for "${name}" not found or not loaded.`);
                return;
            }

            // 4. Проверяем, что звук не заглушен полностью через Gain узлы
            // (проверка this.isMuted не нужна, т.к. она влияет на masterGain.gain.value)
            if (!this.masterGain || !this.sfxGain || this.masterGain.gain.value <= 0 || this.sfxGain.gain.value <= 0) {
                 console.log(`AudioManager: Sound "${name}" skipped due to zero volume (Master: ${this.masterGain?.gain.value.toFixed(2)}, SFX: ${this.sfxGain?.gain.value.toFixed(2)}).`);
                return;
            }

            try {
                // 5. Создаем источник звука (AudioBufferSourceNode)
                const source = this.audioContext.createBufferSource();
                source.buffer = buffer;

                // 6. Подключаем источник к узлу громкости эффектов (SFX)
                source.connect(this.sfxGain); // sfxGain уже подключен к masterGain

                // 7. Запускаем воспроизведение немедленно
                source.start(0);
                console.log(`AudioManager: Playing sound "${name}".`); // Лог успешного запуска

            } catch (error) {
                console.error(`AudioManager: Error playing sound "${name}":`, error);
            }
        }

        /**
         * Устанавливает общую громкость.
         * @param {number} value - Громкость от 0.0 до 1.0.
         */
        setMasterVolume(value) {
            // Ограничиваем значение диапазоном 0.0 - 1.0
            const clampedValue = Math.max(0, Math.min(1, value));
            // Сохраняем запрошенное значение для восстановления после Mute
            this.savedMasterVolume = clampedValue;
            // Применяем к узлу громкости, только если звук не заглушен (isMuted = false)
            if (this.masterGain) {
                if (!this.isMuted) {
                    // Используем прямое присваивание для мгновенного изменения
                    this.masterGain.gain.value = clampedValue;
                }
                // Если isMuted=true, masterGain.gain.value останется 0, но savedMasterVolume обновится
            }
            console.log(`AudioManager: Master volume set to ${clampedValue.toFixed(2)} (isMuted: ${this.isMuted}, actual gain: ${this.masterGain?.gain.value.toFixed(2)})`);
        }

        /**
         * Устанавливает громкость звуковых эффектов.
         * @param {number} value - Громкость от 0.0 до 1.0.
         */
        setSfxVolume(value) {
            // Ограничиваем значение диапазоном 0.0 - 1.0
            const clampedValue = Math.max(0, Math.min(1, value));
            // Сохраняем значение на случай, если понадобится его получить
            this.savedSfxVolume = clampedValue;
            // Применяем к узлу громкости SFX
            if (this.sfxGain) {
                 this.sfxGain.gain.value = clampedValue;
            }
            console.log(`AudioManager: SFX volume set to ${clampedValue.toFixed(2)}`);
        }

        /**
         * Переключает состояние Mute (заглушения всех звуков через MasterGain).
         * @param {boolean} shouldMute - true, чтобы заглушить, false - чтобы включить звук.
         */
        toggleMute(shouldMute) {
            // Если запрошенное состояние совпадает с текущим, ничего не делаем
            if (this.isMuted === shouldMute) {
                // console.log(`AudioManager: toggleMute(${shouldMute}) called, but state is already ${this.isMuted}. No change.`);
                return;
            }

            this.isMuted = shouldMute; // Обновляем флаг состояния Mute

            if (this.masterGain) {
                if (this.isMuted) {
                    // Заглушаем: устанавливаем громкость MasterGain в 0
                    this.masterGain.gain.value = 0;
                    console.log("AudioManager: Sounds Muted (MasterGain set to 0).");
                } else {
                    // Включаем звук: восстанавливаем сохраненную громкость MasterGain
                    this.masterGain.gain.value = this.savedMasterVolume;
                    console.log(`AudioManager: Sounds Unmuted (MasterGain restored to ${this.savedMasterVolume.toFixed(2)}).`);
                }
            } else {
                console.warn("AudioManager: toggleMute called, but masterGain node does not exist.");
            }

            // Обновляем текст кнопки в UI (через main.js)
            // Проверяем наличие функции перед вызовом
            if (typeof window.updateMuteButtonText === 'function') {
                 window.updateMuteButtonText(this.isMuted);
            } else {
                console.warn("AudioManager: window.updateMuteButtonText function not found.");
            }
        }

        /**
         * Приостанавливает работу AudioContext (например, при неактивной вкладке).
         */
        suspendContext() {
            // Проверяем, есть ли контекст и находится ли он в состоянии 'running'
            if (this.audioContext && this.audioContext.state === 'running') {
                console.log("AudioManager: Attempting to suspend AudioContext...");
                this.audioContext.suspend()
                    .then(() => console.log("AudioManager: AudioContext suspended successfully."))
                    .catch(err => console.error("AudioManager: Error suspending context:", err));
            } else {
                 console.log(`AudioManager: suspendContext called, but context not running (State: ${this.audioContext?.state}). No action taken.`);
            }
        }

        /**
         * Возобновляет работу AudioContext (например, при активации вкладки).
         * Важно: может потребоваться взаимодействие пользователя, если контекст был создан в 'suspended'.
         */
        resumeContext() {
            // Проверяем, есть ли контекст и находится ли он в состоянии 'suspended'
            if (this.audioContext && this.audioContext.state === 'suspended') {
                console.log("AudioManager: Attempting to resume suspended AudioContext...");
                this.audioContext.resume()
                    .then(() => console.log("AudioManager: AudioContext resumed successfully."))
                    // Ошибку выводим в консоль, но не прерываем выполнение
                    .catch(err => console.error("AudioManager: Error resuming context (may need user interaction first):", err));
            }
            // Также проверяем, если контекста нет или он закрыт, пытаемся создать заново
            // Это может произойти, если вкладка была закрыта и открыта снова, или произошла ошибка
            else if (!this.audioContext || this.audioContext.state === 'closed') {
                console.log("AudioManager: resumeContext - Attempting to recreate context (was null or closed).");
                this._createContextIfNeeded(); // Попытка пересоздать контекст и узлы
            }
            // Если контекст уже 'running', ничего не делаем
            // else if (this.audioContext && this.audioContext.state === 'running') {
            //    console.log("AudioManager: resumeContext called, but context already running.");
            // }
        }

    } // --- Конец класса AudioManager ---

    // Делаем класс доступным глобально
    window.AudioManager = AudioManager;
    console.log("AudioManager class loaded and assigned to window.AudioManager.");

})(); // --- Конец IIFE ---