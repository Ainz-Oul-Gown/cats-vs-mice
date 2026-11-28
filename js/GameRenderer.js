// js/GameRenderer.js
(function () {
    // --- Получаем зависимости (glMatrix) ---
    if (typeof window.glMatrix === 'undefined') {
        throw new Error("Fatal: gl-matrix library (glMatrix object) not found. Ensure gl-matrix-min.js is loaded before GameRenderer.js");
    }
    const { mat4 } = window.glMatrix;

    console.log("Loading GameRenderer class...");

    // --- Константы, связанные с рендерингом ---
    // Вершины и индексы для стандартного квадрата 1x1 (центр в 0,0) с UV-координатами
    // Формат: X, Y, U, V
    const QUAD_VERTICES = [
        // X,   Y,    U,   V
        -0.5,  0.5,  0.0, 1.0, // Верхний левый
        -0.5, -0.5,  0.0, 0.0, // Нижний левый
        0.5,  0.5,  1.0, 1.0, // Верхний правый
        0.5, -0.5,  1.0, 0.0, // Нижний правый
    ];
    const QUAD_INDICES = [0, 1, 2, 1, 3, 2]; // Порядок для TRIANGLES

    // Константы для эффекта ряби
    const RIPPLE_FADE_TIME = 1.5; // Время затухания ряби в секундах
    const MAX_RIPPLES = 5;      // Макс. кол-во одновременно активных кругов ряби (должно совпадать с шейдером)

    // Константа размера чанка (в тайлах)
    const CHUNK_SIZE_TILES = 16;

    /**
     * Класс GameRenderer отвечает за всю логику отрисовки с использованием WebGL.
     * Инициализирует шейдеры, буферы, FBO и выполняет рендеринг сцены.
     */
    class GameRenderer {
        /**
         * Создает экземпляр рендерера.
         * @param {WebGLRenderingContext} gl - Контекст WebGL.
         * @param {object} shaderPrograms - Объект с скомпилированными шейдерными программами.
         * @param {object} textures - Объект с загруженными WebGL текстурами (не тайлсеты).
         * @param {object} mapData - Распарсенные JSON данные карты Tiled.
         * @param {object} tilesetImageObjects - ОБЪЕКТ с загруженными Image тайлсетов { url: Image }.
         */
        constructor(gl, shaderPrograms, textures, mapData, tilesetImageObjects) {
            this.gl = gl;
            this.shaderPrograms = shaderPrograms;
            this.textures = textures; // e.g., { fish: fishTexture }
            this.mapData = mapData;
            this.tilesetImageObjects = tilesetImageObjects || {}; // { imageUrl: HTMLImageElement }

            this.lowQualityMode = false; // Флаг качества рендеринга

            // --- WebGL Ресурсы ---
            this.glInfo = {};       // Хранилище locations шейдеров
            this.buffers = {};      // Буферы (для квадрата)
            this.tilesetTextures = {}; // WebGL текстуры для тайлсетов { imageUrl: WebGLTexture }
            this.mapChunks = [];    // Пред-рендеренные чанки карты [{ texture, worldX, worldY, widthPx, heightPx }]

            // FBO для пинг-понга пост-эффектов
            this.fboPing = null;
            this.fboTexturePing = null;
            this.fboPong = null;
            this.fboTexturePong = null;
            this.fboWidth = 0;      // Текущие размеры FBO
            this.fboHeight = 0;
            // Старые имена для возможной совместимости (указывают на Ping FBO)
            this.fbo = null;
            this.fboTexture = null;

            // --- Матрицы ---
            this.modelViewMatrix = mat4.create();
            this.tempMatrix = mat4.create(); // Для временных расчетов (FSQ проекция)
            this.screenProjectionMatrix = mat4.create(); // Для рендера UI/анимации паузы
            this.chunkProjectionMatrix = mat4.create(); // Для рендера ВНУТРИ чанка

            // --- Состояния для эффектов ---
            this.rippleFadeTime = RIPPLE_FADE_TIME;
            // Предварительно аллоцированные массивы для данных ряби
            this.rippleCentersData = new Float32Array(MAX_RIPPLES * 2);
            this.rippleStartTimesData = new Float32Array(MAX_RIPPLES);

            console.log("GameRenderer instance created. Tileset images provided:", Object.keys(this.tilesetImageObjects).length);

            // --- Инициализация ---
            // Порядок важен!
            this.createTilesetTextures(); // 1. Создаем текстуры из загруженных картинок тайлсетов
            this.initWebGL();             // 2. Инициализируем шейдеры, буферы, базовые настройки GL
            this.createFramebuffers();    // 3. Создаем FBO для пинг-понга
            this.preRenderMapChunks();    // 4. Пре-рендерим карту в текстуры чанков
        }

        /**
         * Устанавливает режим качества рендеринга.
         * @param {boolean} isLowQuality - true для включения режима низкого качества.
         */
        setQualityMode(isLowQuality) {
            if (this.lowQualityMode !== isLowQuality) {
                console.log(`Renderer: Setting Quality Mode to ${isLowQuality ? 'LOW' : 'HIGH'}`);
                this.lowQualityMode = isLowQuality;
                // Здесь можно добавить логику изменения параметров рендеринга,
                // например, отключение эффектов, изменение фильтрации текстур и т.д.
            }
        }

        /**
         * Вспомогательный метод для создания ОДНОЙ пары FBO + Текстура.
         * @param {number} width - Ширина текстуры/FBO.
         * @param {number} height - Высота текстуры/FBO.
         * @returns {{fbo: WebGLFramebuffer | null, texture: WebGLTexture | null}}
         */
        _createFBOTexturePair(width, height) {
            const gl = this.gl;
            let fbo = null;
            let texture = null;

            try {
                texture = gl.createTexture();
                if (!texture) throw new Error("gl.createTexture failed");
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); // Можно NEAREST для пиксель-арта
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); // Можно NEAREST
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

                fbo = gl.createFramebuffer();
                if (!fbo) throw new Error("gl.createFramebuffer failed");
                gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

                const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
                if (status !== gl.FRAMEBUFFER_COMPLETE) {
                    throw new Error('Framebuffer incomplete: ' + this.glErrorToString(status));
                }

                console.log(`Renderer: FBO/Texture pair created successfully for ${width}x${height}`);
                return { fbo, texture };

            } catch (error) {
                console.error("Renderer: Error creating FBO/Texture pair:", error);
                if (texture) gl.deleteTexture(texture);
                if (fbo) gl.deleteFramebuffer(fbo);
                return { fbo: null, texture: null };
            } finally {
                // Важно отвязать все после операций
                gl.bindTexture(gl.TEXTURE_2D, null);
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            }
        }

        /**
         * Создает или пересоздает оба FBO (Ping и Pong) для пост-эффектов.
         * Вызывается при инициализации и ресайзе.
         */
        createFramebuffers() {
            const gl = this.gl;
            const width = gl.drawingBufferWidth;
            const height = gl.drawingBufferHeight;
            if (width <= 0 || height <= 0) {
                console.warn(`Renderer: Invalid dimensions for FBOs: ${width}x${height}. Skipping FBO creation.`);
                return; // Не создаем FBO с нулевыми размерами
            }

            // Сохраняем текущие размеры
            this.fboWidth = width;
            this.fboHeight = height;

            // Удаляем старые ресурсы, если они существуют
            if (this.fboPing) gl.deleteFramebuffer(this.fboPing);
            if (this.fboTexturePing) gl.deleteTexture(this.fboTexturePing);
            if (this.fboPong) gl.deleteFramebuffer(this.fboPong);
            if (this.fboTexturePong) gl.deleteTexture(this.fboTexturePong);
            this.fboPing = null; this.fboTexturePing = null;
            this.fboPong = null; this.fboTexturePong = null;
            this.fbo = null; this.fboTexture = null; // Обнуляем и старые ссылки

            console.log("Renderer: Creating Ping-Pong FBOs...");
            const pairPing = this._createFBOTexturePair(width, height);
            const pairPong = this._createFBOTexturePair(width, height);

            this.fboPing = pairPing.fbo;
            this.fboTexturePing = pairPing.texture;
            this.fboPong = pairPong.fbo;
            this.fboTexturePong = pairPong.texture;

            // Обновляем старые ссылки для обратной совместимости (указывают на Ping FBO)
            this.fbo = this.fboPing;
            this.fboTexture = this.fboTexturePing;


            if (!this.fboPing || !this.fboPong) {
                console.error("Renderer: Failed to create one or both Ping-Pong FBOs!");
                // Это критическая ошибка, если пост-эффекты обязательны
                // Можно выбросить ошибку или отключить пост-эффекты
            } else {
                console.log("Renderer: Ping-Pong FBOs created/resized successfully.");
            }
        }

        /**
         * Алиас для `createFramebuffers` для совместимости со старыми вызовами.
         */
        createFramebuffer() {
            this.createFramebuffers();
        }

        /**
         * Создает WebGL текстуры из переданных HTMLImageElement тайлсетов.
         */
        createTilesetTextures() {
            const gl = this.gl;
            if (!gl) { console.error("Renderer: Cannot create textures, WebGL context missing."); return; }

            console.log("Renderer: Creating WebGL textures for all tilesets...");
            this.tilesetTextures = {}; // Очищаем перед созданием

            for (const imagePath in this.tilesetImageObjects) {
                const image = this.tilesetImageObjects[imagePath];
                if (!image || !(image instanceof HTMLImageElement) || !image.complete || image.naturalWidth === 0) {
                    console.warn(`Renderer: Skipping texture creation for invalid or incomplete image: ${imagePath}`);
                    continue;
                }

                try {
                    console.log(`Renderer: Creating texture for ${imagePath} (${image.width}x${image.height})`);
                    const texture = gl.createTexture();
                    if (!texture) throw new Error("gl.createTexture() returned null");

                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    // Указываем, что альфа в PNG не преумножена (стандарт для большинства PNG)
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

                    // Используем NEAREST для пиксель-арта, чтобы избежать размытия
                    // или LINEAR для более сглаженного вида
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                    // CLAMP_TO_EDGE обязательно, чтобы избежать артефактов на краях тайлов
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

                    this.tilesetTextures[imagePath] = texture;
                    console.log(`Renderer: Texture created successfully for ${imagePath}`);

                } catch (error) {
                    console.error(`Renderer: Error creating texture for ${imagePath}:`, error);
                } finally {
                    gl.bindTexture(gl.TEXTURE_2D, null); // Отвязываем текстуру
                }
            }
            console.log("Renderer: Finished creating tileset textures.");
        }

        /**
         * Инициализирует WebGL: получает locations шейдеров, создает буферы, устанавливает начальные состояния.
         */
        initWebGL() {
            const gl = this.gl;
            this.glInfo = {}; // Очищаем информацию о locations
            let errorFound = false;

            // --- Функция для проверки locations ---
            const checkLocations = (shaderName, locations) => {
                for (const type in locations) { // attribLocations, uniformLocations
                    for (const name in locations[type]) {
                        const loc = locations[type][name];
                        if (loc === null || loc === -1) {
                            console.error(`Renderer: Failed to get location '${name}' (${type}) for shader '${shaderName}'`);
                            errorFound = true;
                        }
                    }
                }
            };

            // --- Получение locations для всех шейдеров ---
            // Basic Shader
            const basicProgram = this.shaderPrograms.basic;
            if (basicProgram) {
                this.glInfo.basic = {
                    program: basicProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(basicProgram, 'aVertexPosition'),
                        // textureCoord: gl.getAttribLocation(basicProgram, 'aTextureCoord'), // <-- УДАЛИ или закомментируй эту строку
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(basicProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(basicProgram, 'uModelViewMatrix'),
                        color: gl.getUniformLocation(basicProgram, 'uColor'),
                    },
                };
                checkLocations('basic', this.glInfo.basic);
                // Убедись, что checkLocations не будет ругаться на отсутствие textureCoord,
                // или измени checkLocations, чтобы он не требовал все возможные locations.
                // Возможно, проще временно закомментировать вызов checkLocations для basic,
                // пока не убедишься, что остальное работает.
            } else { console.error("Renderer: Basic shader program missing!"); errorFound = true; }

            // Ripple Shader
            const rippleProgram = this.shaderPrograms.ripple;
            if (rippleProgram) {
                this.glInfo.ripple = {
                    program: rippleProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(rippleProgram, 'aVertexPosition'),
                        textureCoord: gl.getAttribLocation(rippleProgram, 'aTextureCoord'),
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(rippleProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(rippleProgram, 'uModelViewMatrix'),
                        sampler: gl.getUniformLocation(rippleProgram, 'uSampler'),
                        resolution: gl.getUniformLocation(rippleProgram, 'uResolution'),
                        time: gl.getUniformLocation(rippleProgram, 'uTime'),
                        rippleCenters: gl.getUniformLocation(rippleProgram, 'uRippleCenters'), // vec2[MAX_RIPPLES]
                        rippleStartTimes: gl.getUniformLocation(rippleProgram, 'uRippleStartTimes'), // float[MAX_RIPPLES]
                        activeRippleCount: gl.getUniformLocation(rippleProgram, 'uActiveRippleCount'), // int
                        rippleScale: gl.getUniformLocation(rippleProgram, 'uRippleScale'), // float
                    },
                };
                checkLocations('ripple', this.glInfo.ripple);
            } else { console.error("Renderer: Ripple shader program missing!"); errorFound = true; }

            // Texture Shader
            const textureProgram = this.shaderPrograms.texture;
            if (textureProgram) {
                this.glInfo.texture = {
                    program: textureProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(textureProgram, 'aVertexPosition'),
                        textureCoord: gl.getAttribLocation(textureProgram, 'aTextureCoord'),
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(textureProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(textureProgram, 'uModelViewMatrix'),
                        sampler: gl.getUniformLocation(textureProgram, 'uSampler'),
                    },
                };
                checkLocations('texture', this.glInfo.texture);
            } else { console.error("Renderer: Texture shader program missing!"); errorFound = true; }

            // Bubble Shader
            const bubbleProgram = this.shaderPrograms.bubble;
            if (bubbleProgram) {
                this.glInfo.bubble = {
                    program: bubbleProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(bubbleProgram, 'aVertexPosition'),
                        textureCoord: gl.getAttribLocation(bubbleProgram, 'aTextureCoord'), // Нужен для vTextureCoord в frag
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(bubbleProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(bubbleProgram, 'uModelViewMatrix'),
                        color: gl.getUniformLocation(bubbleProgram, 'uColor'),
                    },
                };
                checkLocations('bubble', this.glInfo.bubble);
                if(!errorFound) console.log("Renderer: Bubble shader locations obtained successfully.");
            } else { console.error("Renderer: Bubble shader program missing!"); errorFound = true; }

            // Tilemap Shader
            const tilemapProgram = this.shaderPrograms.tilemap;
            if (tilemapProgram) {
                this.glInfo.tilemap = {
                    program: tilemapProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(tilemapProgram, 'aVertexPosition'),
                        textureCoord: gl.getAttribLocation(tilemapProgram, 'aTextureCoord'),
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(tilemapProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(tilemapProgram, 'uModelViewMatrix'),
                        sampler: gl.getUniformLocation(tilemapProgram, 'uSampler'),
                        uvOffset: gl.getUniformLocation(tilemapProgram, 'uUvOffset'),
                        uvScale: gl.getUniformLocation(tilemapProgram, 'uUvScale'),
                    },
                };
                checkLocations('tilemap', this.glInfo.tilemap);
                // --- Устанавливаем сэмплер по умолчанию на ЮНИТ 0 ---
                // Это важно, т.к. preRenderMapChunks будет использовать ЮНИТ 1
                if (!errorFound && this.glInfo.tilemap.uniformLocations.sampler !== null) {
                    gl.useProgram(tilemapProgram);
                    gl.uniform1i(this.glInfo.tilemap.uniformLocations.sampler, 0);
                    gl.useProgram(null); // Отвязываем программу
                    console.log("Renderer: Tilemap default sampler set to 0.");
                }
            } else { console.error("Renderer: Tilemap shader program missing!"); errorFound = true; }

            // Circle Shader
            const circleProgram = this.shaderPrograms.circle;
            if (circleProgram) {
                this.glInfo.circle = {
                    program: circleProgram,
                    attribLocations: {
                        vertexPosition: gl.getAttribLocation(circleProgram, 'aVertexPosition'),
                        textureCoord: gl.getAttribLocation(circleProgram, 'aTextureCoord'), // Нужен для vUv в frag
                    },
                    uniformLocations: {
                        projectionMatrix: gl.getUniformLocation(circleProgram, 'uProjectionMatrix'),
                        modelViewMatrix: gl.getUniformLocation(circleProgram, 'uModelViewMatrix'),
                        color: gl.getUniformLocation(circleProgram, 'uColor'),
                    },
                };
                checkLocations('circle', this.glInfo.circle);
                if(!errorFound) console.log("Renderer: Circle shader locations obtained successfully.");
            } else { console.error("Renderer: Circle shader program missing!"); errorFound = true; }


            if (errorFound) {
                throw new Error("Renderer: Shader location errors detected during WebGL initialization. Check console.");
            }

            // --- Создание Буферов для стандартного квадрата ---
            this.buffers.quadVertex = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.quadVertex);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(QUAD_VERTICES), gl.STATIC_DRAW);

            this.buffers.quadIndex = gl.createBuffer();
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.quadIndex);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(QUAD_INDICES), gl.STATIC_DRAW);

            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);


            // --- Начальные настройки состояния WebGL ---
            // Цвет фона устанавливается в drawScene перед clear
            gl.enable(gl.BLEND); // Включаем смешивание по умолчанию
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); // Стандартное смешивание для не-преумноженной альфы
            gl.disable(gl.DEPTH_TEST); // Глубина не нужна для 2D
            gl.disable(gl.CULL_FACE);  // Отключаем отсечение граней (для 2D квадратов не нужно)
            gl.depthMask(false);      // Запрещаем запись в буфер глубины

            console.log("GameRenderer WebGL initialized successfully.");
        }

        /**
         * Вспомогательная функция для поиска тайлсета по GID тайла.
         * @param {number} gid - Global ID тайла.
         * @returns {object | null} - Найденный объект тайлсета из mapData или null.
         */
        findTilesetForGid(gid) {
            if (!this.mapData || !this.mapData.tilesets || gid <= 0) return null;
            // Ищем с конца, т.к. тайлсеты обычно упорядочены по firstgid
            for (let i = this.mapData.tilesets.length - 1; i >= 0; i--) {
                const tileset = this.mapData.tilesets[i];
                if (tileset.firstgid <= gid) {
                    // Дополнительно проверяем, что GID в пределах тайлсета (на случай ошибок в Tiled)
                    if (!tileset.tilecount || gid < tileset.firstgid + tileset.tilecount) {
                        return tileset;
                    } else {
                        // GID больше, чем количество тайлов в этом тайлсете
                        console.warn(`Renderer: GID ${gid} is outside the tile count of tileset '${tileset.name}' (firstgid: ${tileset.firstgid}, tilecount: ${tileset.tilecount}). Skipping.`);
                        return null;
                    }
                }
            }
            // console.warn(`Renderer: Tileset not found for GID: ${gid}`);
            return null; // Не найден подходящий тайлсет
        }

        /**
         * Пре-рендерит все тайловые слои карты в отдельные текстуры-чанки.
         * Использует временный FBO и tilemap шейдер.
         * Читает текстуры тайлсетов из ТЕКСТУРНОГО ЮНИТА 1, чтобы избежать feedback loop.
         */
        preRenderMapChunks() {
            const gl = this.gl;
            console.log("Renderer: Starting pre-rendering of map chunks...");

            if (!gl || !this.mapData || !this.mapData.layers || !this.tilesetTextures || Object.keys(this.tilesetTextures).length === 0) {
                console.error("Renderer: Cannot pre-render chunks - missing GL, map data, or tileset textures.");
                return;
            }

            const mapWidthTiles = this.mapData.width;
            const mapHeightTiles = this.mapData.height;
            const tileWidthPx = this.mapData.tilewidth;
            const tileHeightPx = this.mapData.tileheight;

            if (!mapWidthTiles || !mapHeightTiles || !tileWidthPx || !tileHeightPx) {
                console.error("Renderer: Invalid map dimensions in mapData."); return;
            }

            const tilemapShaderInfo = this.glInfo.tilemap;
            if (!tilemapShaderInfo || !tilemapShaderInfo.program) {
                console.error("Renderer: Tilemap shader info missing for pre-rendering."); return;
            }

            console.log(`Renderer: Pre-rendering map into ${CHUNK_SIZE_TILES}x${CHUNK_SIZE_TILES} tile chunks...`);
            this.mapChunks = []; // Очищаем старые чанки

            const numChunksX = Math.ceil(mapWidthTiles / CHUNK_SIZE_TILES);
            const numChunksY = Math.ceil(mapHeightTiles / CHUNK_SIZE_TILES);

            // Создаем временный FBO для рендеринга чанков
            const chunkFBO = gl.createFramebuffer();
            if (!chunkFBO) { console.error("Renderer: Failed to create temporary FBO for chunk rendering."); return; }

            // --- Настройки WebGL для рендера в текстуру ---
            gl.useProgram(tilemapShaderInfo.program);
            this.bindQuadBuffers(tilemapShaderInfo.attribLocations); // Привязываем геометрию квадрата

            // Включаем атрибуты ОДИН РАЗ перед всеми чанками
            if (tilemapShaderInfo.attribLocations.vertexPosition !== -1) {
                gl.enableVertexAttribArray(tilemapShaderInfo.attribLocations.vertexPosition);
            } else { console.error("Renderer: Vertex position attribute missing for tilemap shader."); gl.deleteFramebuffer(chunkFBO); return; }
            if (tilemapShaderInfo.attribLocations.textureCoord !== -1) {
                gl.enableVertexAttribArray(tilemapShaderInfo.attribLocations.textureCoord);
            } else { console.error("Renderer: Texture coordinate attribute missing for tilemap shader."); gl.deleteFramebuffer(chunkFBO); return; }

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); // Стандартное смешивание
            gl.disable(gl.DEPTH_TEST);
            gl.colorMask(true, true, true, true); // Разрешаем запись во все каналы
            gl.depthMask(false);
            // Отвязываем ЛЮБУЮ текстуру от юнита 0 перед началом (защитная мера)
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, null);


            let currentTilesetTexture = null; // Для оптимизации bindTexture

            // --- Цикл по чанкам ---
            for (let cy = 0; cy < numChunksY; cy++) {
                for (let cx = 0; cx < numChunksX; cx++) {
                    const chunkWorldX = cx * CHUNK_SIZE_TILES * tileWidthPx;
                    const chunkWorldY = cy * CHUNK_SIZE_TILES * tileHeightPx;
                    const currentChunkWidthTiles = Math.min(CHUNK_SIZE_TILES, mapWidthTiles - cx * CHUNK_SIZE_TILES);
                    const currentChunkHeightTiles = Math.min(CHUNK_SIZE_TILES, mapHeightTiles - cy * CHUNK_SIZE_TILES);
                    const chunkWidthPx = currentChunkWidthTiles * tileWidthPx;
                    const chunkHeightPx = currentChunkHeightTiles * tileHeightPx;

                    if (chunkWidthPx <= 0 || chunkHeightPx <= 0) continue; // Пропускаем пустые чанки

                    // --- Создаем текстуру для текущего чанка ---
                    const chunkTexture = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, chunkTexture); // Биндим новую текстуру в юнит 0
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, chunkWidthPx, chunkHeightPx, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

                    // --- Настраиваем FBO для записи в текстуру чанка ---
                    gl.bindFramebuffer(gl.FRAMEBUFFER, chunkFBO);
                    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, chunkTexture, 0);

                    // --- Проверка статуса FBO (важно!) ---
                    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
                    if (status !== gl.FRAMEBUFFER_COMPLETE) {
                        console.error(`Renderer: Chunk FBO incomplete for chunk [${cx}, ${cy}]: ${this.glErrorToString(status)}`);
                        gl.deleteTexture(chunkTexture); // Удаляем текстуру, если FBO не готов
                        continue; // Пропускаем этот чанк
                    }

                    // --- Устанавливаем viewport и очищаем текстуру чанка ---
                    gl.viewport(0, 0, chunkWidthPx, chunkHeightPx);
                    gl.clearColor(0.0, 0.0, 0.0, 0.0); // Полностью прозрачный фон
                    gl.clear(gl.COLOR_BUFFER_BIT);

                    // --- Проекция для рендера ВНУТРИ чанка (Y=0 внизу) ---
                    mat4.ortho(this.chunkProjectionMatrix, 0, chunkWidthPx, 0, chunkHeightPx, -1, 1);
                    gl.uniformMatrix4fv(tilemapShaderInfo.uniformLocations.projectionMatrix, false, this.chunkProjectionMatrix);

                    // --- Итерируем по слоям СНИЗУ ВВЕРХ для правильного наложения ---
                    for (let layerIndex = 0; layerIndex < this.mapData.layers.length; layerIndex++) {
                        const layer = this.mapData.layers[layerIndex];

                        if (!layer.visible || layer.type !== 'tilelayer' || !layer.data) {
                            continue; // Пропускаем невидимые или не тайловые слои
                        }

                        const startTileX = cx * CHUNK_SIZE_TILES;
                        const endTileX = startTileX + currentChunkWidthTiles;
                        const startTileY = cy * CHUNK_SIZE_TILES;
                        const endTileY = startTileY + currentChunkHeightTiles;

                        // --- Итерируем по тайлам внутри слоя и текущего чанка ---
                        for (let ty = startTileY; ty < endTileY; ty++) {
                            for (let tx = startTileX; tx < endTileX; tx++) {
                                const tileIndex = ty * mapWidthTiles + tx;
                                const currentGID = layer.data[tileIndex];

                                if (currentGID > 0) { // Если тайл не пустой
                                    const tilesetInfo = this.findTilesetForGid(currentGID);
                                    if (!tilesetInfo || !tilesetInfo.resolvedImagePath) continue;
                                    const textureToUse = this.tilesetTextures[tilesetInfo.resolvedImagePath];
                                    if (!textureToUse) continue;

                                    // --- Используем ЮНИТ 1 для чтения текстуры тайлсета ---
                                    if (textureToUse !== currentTilesetTexture) {
                                        gl.activeTexture(gl.TEXTURE1); // Активируем ЮНИТ 1
                                        gl.bindTexture(gl.TEXTURE_2D, textureToUse); // Биндим текстуру тайлсета в ЮНИТ 1
                                        gl.uniform1i(tilemapShaderInfo.uniformLocations.sampler, 1); // Говорим шейдеру читать из ЮНИТА 1
                                        currentTilesetTexture = textureToUse;
                                    }
                                    // --------------------------------------------------

                                    // Рассчитываем позицию тайла ОТНОСИТЕЛЬНО ЧАНКА (Y=0 внизу)
                                    const tileChunkRelativeX = (tx - startTileX) * tileWidthPx;
                                    // const tileChunkRelativeY = (currentChunkHeightTiles - 1 - (ty - startTileY)) * tileHeightPx; // Старый вариант с инверсией
                                    const tileChunkRelativeY = (ty - startTileY) * tileHeightPx; // Без инверсии (работает)
                                    const tileRenderX = tileChunkRelativeX + tileWidthPx / 2;
                                    const tileRenderY = tileChunkRelativeY + tileHeightPx / 2;

                                    // Настраиваем ModelView матрицу
                                    mat4.identity(this.modelViewMatrix);
                                    mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [tileRenderX, tileRenderY, 0]);
                                    mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [tileWidthPx, tileHeightPx, 1]);
                                    gl.uniformMatrix4fv(tilemapShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);

                                    // Настраиваем UV
                                    const localTileId = currentGID - tilesetInfo.firstgid;
                                    const tsImageWidth = tilesetInfo.imagewidth || this.tilesetImageObjects[tilesetInfo.resolvedImagePath]?.width || 256;
                                    const tsImageHeight = tilesetInfo.imageheight || this.tilesetImageObjects[tilesetInfo.resolvedImagePath]?.height || 256;
                                    const tileW = tilesetInfo.tilewidth || tileWidthPx;
                                    const tileH = tilesetInfo.tileheight || tileHeightPx;
                                    const tsColumns = tilesetInfo.columns || Math.floor(tsImageWidth / tileW);

                                    if (tsColumns <= 0 || tsImageWidth <= 0 || tsImageHeight <= 0) {
                                        console.error(`Invalid tileset params for GID ${currentGID} in tileset ${tilesetInfo.name}`);
                                        continue;
                                    }

                                    const tilesetTileX = localTileId % tsColumns;
                                    const tilesetTileY = Math.floor(localTileId / tsColumns);
                                    const uMin = (tilesetTileX * tileW) / tsImageWidth;
                                    const vMin = (tilesetTileY * tileH) / tsImageHeight;
                                    const uvOffset = [uMin, vMin];
                                    const uWidth = tileW / tsImageWidth;
                                    const vHeight = tileH / tsImageHeight;
                                    const uvScaleCorrect = [uWidth, vHeight];

                                    gl.uniform2fv(tilemapShaderInfo.uniformLocations.uvOffset, uvOffset);
                                    gl.uniform2fv(tilemapShaderInfo.uniformLocations.uvScale, uvScaleCorrect);

                                    // Рисуем тайл в текстуру чанка
                                    gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);

                                } // Конец if (currentGID > 0)
                            } // end for tx
                        } // end for ty
                    } // --- Конец цикла по слоям ---

                    // --- Сохраняем информацию о готовом чанке ---
                    this.mapChunks.push({
                        texture: chunkTexture, // Сохраняем WebGL текстуру
                        worldX: chunkWorldX,
                        worldY: chunkWorldY,
                        widthPx: chunkWidthPx,
                        heightPx: chunkHeightPx
                    });

                    // --- Отвязываем текстуру от FBO перед переходом к следующему чанку ---
                    // Важно сделать это ДО отвязки самого FBO
                    gl.bindFramebuffer(gl.FRAMEBUFFER, chunkFBO); // Убедимся что FBO активен
                    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);

                    // Отвязываем текстуру тайлсета от юнита 1 (если она была привязана)
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D, null);
                    // Возвращаемся к активному юниту 0
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, null); // Отвязываем и текстуру чанка от юнита 0
                    currentTilesetTexture = null; // Сбрасываем кэш

                } // end for cx
            } // end for cy

            // --- Очистка после всех чанков ---
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); // Отвязываем временный FBO
            gl.deleteFramebuffer(chunkFBO);          // Удаляем временный FBO

            // Выключаем атрибуты
            if (tilemapShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(tilemapShaderInfo.attribLocations.vertexPosition);
            if (tilemapShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(tilemapShaderInfo.attribLocations.textureCoord);

            // Восстанавливаем некоторые состояния GL по умолчанию
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); // Восстанавливаем viewport
            gl.useProgram(null); // Отвязываем шейдерную программу

            console.log(`Renderer: Finished pre-rendering ${this.mapChunks.length} map chunks.`);
        }


        /**
         * Основной метод отрисовки всей игровой сцены с использованием пинг-понг FBO.
         * @param {mat4} projectionMatrix - Матрица проекции для МИРОВЫХ координат.
         * @param {number} currentTimeSeconds - Текущее время игры в секундах.
         * @param {boolean} isPaused - Флаг, находится ли игра на паузе.
         * @param {Array<Tower>} towers - Массив башен.
         * @param {Array<Mouse>} enemies - Массив врагов.
         * @param {Array<Projectile>} projectiles - Массив снарядов.
         * @param {Array<Array<object>>} grid - Игровая сетка (для дебаг-отрисовки).
         * @param {Array<object>} pauseFish - Массив рыбок для анимации паузы.
         * @param {Array<object>} pauseBubbles - Массив пузырьков для анимации паузы.
         * @param {Array<object>} activeRipples - Массив активных эффектов ряби.
         */
        /**
         * Основной метод отрисовки всей игровой сцены...
         * @param {mat4} projectionMatrix - Матрица проекции для МИРОВЫХ координат.
         * @param {number} currentTimeSeconds - Текущее время игры в секундах.
         * @param {boolean} isPaused - Флаг, находится ли игра на паузе.
         * @param {object} cameraInfo - Информация о камере { x, y, zoom }
         * @param {Array<Tower>} towers - Массив башен.
         * // ... другие параметры ...
         * @param {Array<Array<object>>} grid - Игровая сетка (для дебаг-отрисовки).
         * @param {Array<object>} pauseFish - Массив рыбок для анимации паузы.
         * @param {Tower | null} selectedTower - Выделенная башня для отрисовки индикатора.
         * // ... другие параметры ...
         */
        drawScene(
            projectionMatrix,
            currentTimeSeconds,
            isPaused,
            cameraInfo, // <-- Добавляем информацию о камере
            towers,
            enemies,
            projectiles,
            grid,
            pauseFish,
            pauseBubbles,
            activeRipples,
            selectedTower,
            placingTowerType,
            canAffordPlacingTower
        ) {
            const gl = this.gl;
            if (!gl) { console.error("Renderer: Cannot draw scene, WebGL context missing."); return; }

            const canvasWidth = gl.drawingBufferWidth;
            const canvasHeight = gl.drawingBufferHeight;

            if (canvasWidth <= 0 || canvasHeight <= 0) { return; /* Не рисуем на невидимом canvas */ }


            // --- Определяем, нужны ли пост-эффекты и рябь ---
            const canUseRipple = !this.lowQualityMode;
            const useRipple = canUseRipple && isPaused && activeRipples && activeRipples.length > 0;
            const renderToFBO = useRipple || isPaused; // Рендерим в FBO для ряби или для паузы

            // --- Получаем шейдеры ---
            const textureShaderInfo = this.glInfo.texture;
            const basicShaderInfo = this.glInfo.basic;
            const circleShaderInfo = this.glInfo.circle;
            const bubbleShaderInfo = this.glInfo.bubble;
            const rippleShaderInfo = this.glInfo.ripple;

            if (!textureShaderInfo?.program || !basicShaderInfo?.program || !circleShaderInfo?.program || !bubbleShaderInfo?.program || !rippleShaderInfo?.program) {
                console.error("Renderer: One or more required shaders missing in drawScene."); return;
            }

            let finalSourceTexture = null; // Текстура для финального вывода на экран

            // ==============================================================
            // === PASS 1: РЕНДЕР СЦЕНЫ В ПЕРВИЧНЫЙ FBO (ПИНГ) или на ЭКРАН ==
            // ==============================================================
            let sceneTargetFBO = null;

            if (renderToFBO) {
                if (!this.fboPing || !this.fboTexturePing || this.fboWidth !== canvasWidth || this.fboHeight !== canvasHeight) {
                    console.log("Renderer: Recreating FBOs for Pass 1.");
                    this.createFramebuffers();
                    if (!this.fboPing) { console.error("Renderer: Ping FBO unavailable for Pass 1."); return; }
                }
                sceneTargetFBO = this.fboPing;
                finalSourceTexture = this.fboTexturePing; // Результат Pass 1 будет в Ping
            } else {
                sceneTargetFBO = null; // Цель - экран
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTargetFBO);
            gl.viewport(0, 0, this.fboWidth, this.fboHeight); // Размеры FBO или Canvas

            const bgColor = [0.15, 0.25, 0.4, 1.0];
            gl.clearColor(bgColor[0], bgColor[1], bgColor[2], bgColor[3]);
            gl.clear(gl.COLOR_BUFFER_BIT);

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.disable(gl.DEPTH_TEST);
            let worldView = null;
            if (cameraInfo.zoom > 0) {
                const worldViewWidth = canvasWidth / cameraInfo.zoom;
                const worldViewHeight = canvasHeight / cameraInfo.zoom;
                worldView = {
                    left: cameraInfo.x - worldViewWidth / 2,
                    right: cameraInfo.x + worldViewWidth / 2,
                    // Учитываем, что Y в мире может расти вниз
                    top: cameraInfo.y - worldViewHeight / 2,
                    bottom: cameraInfo.y + worldViewHeight / 2,
                };
            }

            // --- 1. Рендерим Чанки Карты ---
            if (textureShaderInfo?.program && this.mapChunks.length > 0 && worldView) { // Добавили проверку worldView
                try {
                    gl.useProgram(textureShaderInfo.program);
                    gl.uniformMatrix4fv(textureShaderInfo.uniformLocations.projectionMatrix, false, projectionMatrix);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.uniform1i(textureShaderInfo.uniformLocations.sampler, 0);
                    this.bindQuadBuffers(textureShaderInfo.attribLocations);
                    if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                    if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);

                    let drawnChunks = 0; // Счетчик для отладки
                    for (const chunk of this.mapChunks) {
                        // --- VVV Проверка видимости чанка (Frustum Culling) VVV ---
                        const chunkRight = chunk.worldX + chunk.widthPx;
                        const chunkBottom = chunk.worldY + chunk.heightPx; // Нижняя граница чанка

                        // Проверка на пересечение AABB (мировые координаты)
                        const isVisible =
                            chunk.worldX < worldView.right &&  // Левая грань чанка левее правой грани вида
                            chunkRight > worldView.left &&   // Правая грань чанка правее левой грани вида
                            chunk.worldY < worldView.bottom && // Верхняя грань чанка выше нижней грани вида (Y растет вниз)
                            chunkBottom > worldView.top;     // Нижняя грань чанка ниже верхней грани вида

                        if (isVisible) {
                            // --- Чанк видим - рисуем его ---
                            drawnChunks++;
                            gl.bindTexture(gl.TEXTURE_2D, chunk.texture);
                            mat4.identity(this.modelViewMatrix);
                            // Центр чанка для translate
                            const centerX = chunk.worldX + chunk.widthPx / 2;
                            const centerY = chunk.worldY + chunk.heightPx / 2;
                            mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [centerX, centerY, 0]);
                            mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [chunk.widthPx, chunk.heightPx, 1]);
                            gl.uniformMatrix4fv(textureShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);
                            gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
                            // --- Конец отрисовки видимого чанка ---
                        }
                        // --- ^^^ Конец проверки видимости ^^^ ---
                    }
                    // console.log(`Drawn chunks: ${drawnChunks} / ${this.mapChunks.length}`); // Раскомментируй для отладки

                    if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                    if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);
                    gl.bindTexture(gl.TEXTURE_2D, null); // Отвязываем последнюю текстуру чанка
                } catch (e) { console.error("Renderer: Error drawing map chunks:", e); }
            } else if (!worldView) {
                console.warn("Renderer: Cannot draw chunks, worldView is null (check camera zoom).");
            }

            // --- 2. Отрисовка Дебаг-сетки ---
            // Проверяем, что placingTowerType - это строка (т.е. не null и не undefined)

            if (typeof placingTowerType === 'string' && this.mapData && grid?.length > 0 && basicShaderInfo?.program) {
                try {

                    gl.useProgram(basicShaderInfo.program);
                    // --- VVV ДОБАВЛЕНО: Установка матрицы проекции ---
                    gl.uniformMatrix4fv(basicShaderInfo.uniformLocations.projectionMatrix, false, projectionMatrix);
                    // --- ^^^ ---

                    // --- VVV ДОБАВЛЕНО: Привязка буферов и включение атрибута ---
                    this.bindQuadBuffers(basicShaderInfo.attribLocations); // Привязываем VBO/IBO и настраиваем указател
                    if (basicShaderInfo.attribLocations.vertexPosition !== -1) {

                        gl.enableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                        const mapTileWidth = this.mapData.tilewidth || 16;
                        const mapTileHeight = this.mapData.tileheight || 16;
                        for (let r = 0; r < grid.length; r++) {
                            if (!grid[r]) continue;
                            for (let c = 0; c < grid[r].length; c++) {
                                const cell = grid[r]?.[c];

                                // Рисуем сетку только для СТРОИТЕЛЬНЫХ клеток
                                if (cell?.buildable && !cell.tower) {
                                    // --- VVV Используем переданный параметр VVV ---
                                    let gridColor = canAffordPlacingTower ? [0.8, 1.0, 0.8, 0.28] : [1.0, 0.8, 0.8, 0.0]; // Зеленая/красная сетка
                                    if (isPaused){
                                        gridColor = canAffordPlacingTower ? [0.8, 1.0, 0.8, 0.3] : [1.0, 0.8, 0.8, 0.0];
                                    }
                                    // --- ^^^ ---
                                    this._drawSingleObjectWebGLInternal( basicShaderInfo, cell.centerX, cell.centerY, mapTileWidth - 2, mapTileHeight - 2, 0, gridColor );
                                }
                            }
                        }
                        gl.disableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                    }
                } catch(e) { console.error("Renderer: Error drawing build grid:", e); }
            }

            // --- 3. Рисуем Радиусы Башен ---
            if (selectedTower && circleShaderInfo?.program) { // Проверяем, что башня выделена
                try {
                    gl.useProgram(circleShaderInfo.program);
                    gl.uniformMatrix4fv(circleShaderInfo.uniformLocations.projectionMatrix, false, projectionMatrix);
                    // Цвет радиуса (например, чуть более заметный, чем простое выделение)
                    const rangeCircleColor = [0.9, 0.9, 1.0, 0.3]; // Светло-голубой полупрозрачный
                    gl.uniform4fv(circleShaderInfo.uniformLocations.color, rangeCircleColor);

                    this.bindQuadBuffers(circleShaderInfo.attribLocations);
                    if (circleShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(circleShaderInfo.attribLocations.vertexPosition);
                    if (circleShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(circleShaderInfo.attribLocations.textureCoord);

                    // Рисуем круг для выделенной башни, используя ее ТЕКУЩИЙ range
                    mat4.identity(this.modelViewMatrix);
                    mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [selectedTower.x, selectedTower.y, 0]);
                    const diameter = selectedTower.range * 2.0; // Берем range из selectedTower
                    mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [diameter, diameter, 1.0]);
                    gl.uniformMatrix4fv(circleShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);
                    gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);

                    // Отключаем атрибуты после отрисовки
                    if (circleShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(circleShaderInfo.attribLocations.vertexPosition);
                    if (circleShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(circleShaderInfo.attribLocations.textureCoord);

                } catch(e) { console.error("Renderer: Error drawing selected tower range:", e); }
            }

            // --- VVV 3.5 Отрисовка ВЫДЕЛЕНИЯ выбранной башни VVV ---
            // Рисуем ПОД башнями, но НАД радиусами
            if (selectedTower && circleShaderInfo?.program) {
                try {
                    gl.useProgram(circleShaderInfo.program);
                    // Можно использовать ту же проекцию, что и для радиусов/объектов
                    gl.uniformMatrix4fv(circleShaderInfo.uniformLocations.projectionMatrix, false, projectionMatrix);
                    // Цвет выделения (например, белый полупрозрачный круг чуть больше башни)
                    const selectionColor = [1.0, 1.0, 1.0, 0.5];
                    gl.uniform4fv(circleShaderInfo.uniformLocations.color, selectionColor);
                    this.bindQuadBuffers(circleShaderInfo.attribLocations);
                    if (circleShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(circleShaderInfo.attribLocations.vertexPosition);
                    if (circleShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(circleShaderInfo.attribLocations.textureCoord);

                    mat4.identity(this.modelViewMatrix);
                    mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [selectedTower.x, selectedTower.y, 0]);
                    // Делаем круг выделения немного больше базового размера башни
                    const selectionDiameter = selectedTower.baseSize * 1.4; // Например, на 40% больше
                    mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [selectionDiameter, selectionDiameter, 1.0]);
                    gl.uniformMatrix4fv(circleShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);
                    gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);

                    if (circleShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(circleShaderInfo.attribLocations.vertexPosition);
                    if (circleShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(circleShaderInfo.attribLocations.textureCoord);
                } catch(e) { console.error("Renderer: Error drawing tower selection indicator:", e); }
            }
            // --- ^^^ Конец отрисовки выделения ^^^ ---

            // --- 4. Рисуем Башни, Врагов, Снаряды ---
            if (basicShaderInfo?.program) {
                try { /* ... код отрисовки объектов ... */
                    gl.useProgram(basicShaderInfo.program);
                    gl.uniformMatrix4fv(basicShaderInfo.uniformLocations.projectionMatrix, false, projectionMatrix);
                    this.bindQuadBuffers(basicShaderInfo.attribLocations);
                    if (basicShaderInfo.attribLocations.vertexPosition !== -1) {
                        gl.enableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                        for (const tower of towers) { this._drawSingleObjectWebGLInternal(basicShaderInfo, tower.x, tower.y, tower.baseSize, tower.baseSize, 0, tower.colorRGBA); }
                        for (const enemy of enemies) { if (!enemy.isActive) continue; const enemyBodyColor = [0.3, 0.3, 0.3, 1.0]; this._drawSingleObjectWebGLInternal(basicShaderInfo, enemy.x, enemy.y, enemy.baseSize, enemy.baseSize, 0, enemyBodyColor); if (enemy.health < enemy.maxHealth) { const barWidth = Math.max(10, enemy.baseSize * 1.5); const barHeight = Math.max(2, enemy.baseSize * 0.2); const barX = enemy.x; const barY = enemy.y - enemy.baseSize * 0.8 - barHeight / 2; const healthRatio = enemy.health / enemy.maxHealth; this._drawSingleObjectWebGLInternal(basicShaderInfo, barX, barY, barWidth, barHeight, 0, [1.0, 0.0, 0.0, 0.8]); if (healthRatio > 0) { const greenBarWidth = barWidth * healthRatio; const greenBarX = barX - (barWidth / 2) * (1 - healthRatio); this._drawSingleObjectWebGLInternal(basicShaderInfo, greenBarX, barY, greenBarWidth, barHeight, 0, [0.0, 1.0, 0.0, 1.0]); } } }
                        for (const proj of projectiles) { if (proj.isActive) this._drawSingleObjectWebGLInternal(basicShaderInfo, proj.x, proj.y, proj.baseSize, proj.baseSize, 0, proj.colorRGBA); }
                        gl.disableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                    }
                } catch(e) { console.error("Renderer: Error drawing basic objects:", e); }
            }

            // --- 5. Рисуем Анимацию Паузы (В ПИНГ FBO) ---
            if (isPaused && renderToFBO) {
                mat4.ortho(this.screenProjectionMatrix, 0, canvasWidth, canvasHeight, 0, -1, 1);
                // Рыбки
                if (textureShaderInfo?.program && this.textures.fish && pauseFish?.length > 0) {
                    try { /* ... код отрисовки рыбок ... */
                        gl.useProgram(textureShaderInfo.program);
                        gl.uniformMatrix4fv(textureShaderInfo.uniformLocations.projectionMatrix, false, this.screenProjectionMatrix);
                        this.bindQuadBuffers(textureShaderInfo.attribLocations);
                        if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                        if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);
                        for (const fish of pauseFish) { const scaleX = fish.speedX < 0 ? -fish.currentVisualSize : fish.currentVisualSize; this._drawSingleTexturedObjectWebGLInternal(textureShaderInfo, this.textures.fish, fish.x, fish.y, scaleX, fish.currentVisualSize, 0); }
                        if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                        if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);
                    } catch (e) { console.error("Renderer: Error drawing fish:", e); }
                }
                // Пузырьки
                if (bubbleShaderInfo?.program && pauseBubbles?.length > 0) {
                    try { /* ... код отрисовки пузырьков ... */
                        gl.useProgram(bubbleShaderInfo.program);
                        gl.uniformMatrix4fv(bubbleShaderInfo.uniformLocations.projectionMatrix, false, this.screenProjectionMatrix);
                        this.bindQuadBuffers(bubbleShaderInfo.attribLocations);
                        if (bubbleShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(bubbleShaderInfo.attribLocations.vertexPosition);
                        if (bubbleShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(bubbleShaderInfo.attribLocations.textureCoord);
                        for (const bubble of pauseBubbles) { this._drawSingleObjectWebGLInternal(bubbleShaderInfo, bubble.x, bubble.y, bubble.currentVisualSize, bubble.currentVisualSize, 0, bubble.colorRGBA); }
                        if (bubbleShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(bubbleShaderInfo.attribLocations.vertexPosition);
                        if (bubbleShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(bubbleShaderInfo.attribLocations.textureCoord);
                    } catch (e) { console.error("Renderer: Error drawing bubbles:", e); }
                }
            }

            // --- Отвязываем первичный FBO после Pass 1 ---
            if (sceneTargetFBO) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            }

            // ==============================================================
            // === PASS 2: ПОСТ-ЭФФЕКТ (РЯБЬ) -> ВТОРИЧНЫЙ FBO (ПОНГ) ========
            // ==============================================================
            if (useRipple) {
                if (!this.fboPong || !this.fboTexturePong) {
                    console.error("Renderer: Pong FBO unavailable for ripple effect. Skipping effect.");
                    // finalSourceTexture останется fboTexturePing
                } else {
                    const effectTargetFBO = this.fboPong;
                    const effectSourceTexture = this.fboTexturePing; // Читаем из результата Pass 1

                    gl.bindFramebuffer(gl.FRAMEBUFFER, effectTargetFBO);
                    gl.viewport(0, 0, this.fboWidth, this.fboHeight);
                    // Очистка не нужна, FSQ все перекроет

                    try {
                        gl.useProgram(rippleShaderInfo.program);
                        gl.disable(gl.BLEND);

                        // Настройка uniforms ряби
                        gl.activeTexture(gl.TEXTURE0); // Используем юнит 0 для чтения текстуры сцены
                        gl.bindTexture(gl.TEXTURE_2D, effectSourceTexture);
                        gl.uniform1i(rippleShaderInfo.uniformLocations.sampler, 0);

                        const count = Math.min(activeRipples.length, MAX_RIPPLES);
                        // ... (заполнение rippleCentersData, rippleStartTimesData) ...
                        for (let i = 0; i < count; i++) { this.rippleCentersData[i * 2 + 0] = activeRipples[i].screenX; this.rippleCentersData[i * 2 + 1] = activeRipples[i].screenY; this.rippleStartTimesData[i] = activeRipples[i].startTime; }
                        for (let i = count; i < MAX_RIPPLES; i++) { this.rippleCentersData[i * 2 + 0] = -1.0; this.rippleCentersData[i * 2 + 1] = -1.0; this.rippleStartTimesData[i] = 0.0; }

                        gl.uniform1f(rippleShaderInfo.uniformLocations.time, currentTimeSeconds);
                        const rippleScaleValue = 0.03 + (0.04 * (canvasWidth / 1000));
                        gl.uniform1f(rippleShaderInfo.uniformLocations.rippleScale, Math.max(0.01, rippleScaleValue));
                        gl.uniform1i(rippleShaderInfo.uniformLocations.activeRippleCount, count);
                        gl.uniform2fv(rippleShaderInfo.uniformLocations.rippleCenters, this.rippleCentersData);
                        gl.uniform1fv(rippleShaderInfo.uniformLocations.rippleStartTimes, this.rippleStartTimesData);
                        if (rippleShaderInfo.uniformLocations.resolution) { gl.uniform2f(rippleShaderInfo.uniformLocations.resolution, canvasWidth, canvasHeight); }

                        // Матрицы для FSQ
                        mat4.ortho(this.tempMatrix, -1, 1, -1, 1, -1, 1);
                        gl.uniformMatrix4fv(rippleShaderInfo.uniformLocations.projectionMatrix, false, this.tempMatrix);
                        mat4.identity(this.modelViewMatrix);
                        mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [2.0, 2.0, 1.0]);
                        gl.uniformMatrix4fv(rippleShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);

                        // Рисуем FSQ (Пинг -> Понг с эффектом)
                        this.bindQuadBuffers(rippleShaderInfo.attribLocations);
                        if (rippleShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(rippleShaderInfo.attribLocations.vertexPosition);
                        if (rippleShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(rippleShaderInfo.attribLocations.textureCoord);
                        gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
                        if (rippleShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(rippleShaderInfo.attribLocations.vertexPosition);
                        if (rippleShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(rippleShaderInfo.attribLocations.textureCoord);

                        finalSourceTexture = this.fboTexturePong; // Результат теперь в Понг

                    } catch (rippleError) {
                        console.error("Renderer: Error during Pass 2 (Ripple Effect):", rippleError);
                        // Оставляем finalSourceTexture = fboTexturePing (результат Pass 1)
                    } finally {
                        gl.bindTexture(gl.TEXTURE_2D, null);
                        gl.bindFramebuffer(gl.FRAMEBUFFER, null); // Отвязываем Понг FBO
                    }
                }
            }
            // Если не было ряби, finalSourceTexture остался fboTexturePing (если renderToFBO было true)

            // ==============================================================
            // === PASS 3: ФИНАЛЬНЫЙ ВЫВОД НА ЭКРАН (из FBO) ===============
            // ==============================================================
            if (finalSourceTexture) { // Только если мы рендерили в FBO в Pass 1
                gl.bindFramebuffer(gl.FRAMEBUFFER, null); // Цель - экран
                gl.viewport(0, 0, canvasWidth, canvasHeight);
                // Очистка не нужна, FSQ все перекроет

                try {
                    gl.useProgram(textureShaderInfo.program); // Простой текстурный шейдер
                    gl.disable(gl.BLEND);

                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, finalSourceTexture); // Читаем из Пинг или Понг
                    gl.uniform1i(textureShaderInfo.uniformLocations.sampler, 0);

                    // Матрицы для FSQ
                    mat4.ortho(this.tempMatrix, -1, 1, -1, 1, -1, 1);
                    gl.uniformMatrix4fv(textureShaderInfo.uniformLocations.projectionMatrix, false, this.tempMatrix);
                    mat4.identity(this.modelViewMatrix);
                    mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [2.0, 2.0, 1.0]);
                    gl.uniformMatrix4fv(textureShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);

                    // Рисуем FSQ (Пинг/Понг -> Экран)
                    this.bindQuadBuffers(textureShaderInfo.attribLocations);
                    if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                    if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.enableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);
                    gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
                    if (textureShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.vertexPosition);
                    if (textureShaderInfo.attribLocations.textureCoord !== -1) gl.disableVertexAttribArray(textureShaderInfo.attribLocations.textureCoord);

                } catch (finalPassError) {
                    console.error("Renderer: Error during Pass 3 (Final Blit):", finalPassError);
                } finally {
                    gl.bindTexture(gl.TEXTURE_2D, null);
                }
            }
            // Если finalSourceTexture == null, значит Pass 1 рисовал сразу на экран

            // ==============================================================
            // === PASS 4: ОВЕРЛЕЙ ПАУЗЫ (поверх всего на экран) ===========
            // ==============================================================
            if (isPaused) {
                try {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null); // Убедимся, что цель - экран
                    gl.useProgram(basicShaderInfo.program);
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    const overlayColor = [0.1, 0.1, 0.15, 0.4];
                    // Матрицы для FSQ
                    mat4.ortho(this.tempMatrix, -1, 1, -1, 1, -1, 1);
                    gl.uniformMatrix4fv(basicShaderInfo.uniformLocations.projectionMatrix, false, this.tempMatrix);
                    mat4.identity(this.modelViewMatrix);
                    mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [2.0, 2.0, 1.0]);
                    gl.uniformMatrix4fv(basicShaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);
                    gl.uniform4fv(basicShaderInfo.uniformLocations.color, overlayColor);
                    // Рисуем FSQ оверлей
                    this.bindQuadBuffers(basicShaderInfo.attribLocations);
                    if (basicShaderInfo.attribLocations.vertexPosition !== -1) gl.enableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                    gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
                    if (basicShaderInfo.attribLocations.vertexPosition !== -1) gl.disableVertexAttribArray(basicShaderInfo.attribLocations.vertexPosition);
                } catch (overlayError) { console.error("Renderer: Error during Overlay Pass:", overlayError); }
            }

            // Финальная проверка ошибок GL
            const err = gl.getError();
            if (err !== gl.NO_ERROR) {
                console.error(`Renderer: WebGL Error at VERY end of drawScene: ${this.glErrorToString(err)}`);
            }

        } // --- Конец drawScene ---


        /**
         * Привязывает буферы вершин и индексов для стандартного квадрата
         * и настраивает указатели атрибутов для текущего шейдера.
         * @param {object} attribLocations - Объект с locations атрибутов текущего шейдера.
         */
        bindQuadBuffers(attribLocations) {
            const gl = this.gl;
            if (!this.buffers.quadVertex || !this.buffers.quadIndex) {
                console.error("Renderer: Quad buffers not initialized!"); return;
            }
            if (!attribLocations || typeof attribLocations.vertexPosition === 'undefined') { // Проверяем хотя бы позицию
                console.error("Renderer: Attribute locations missing or invalid for bindQuadBuffers!"); return;
            }

            gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.quadVertex);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.quadIndex);

            const stride = (2 + 2) * Float32Array.BYTES_PER_ELEMENT; // 2 float для pos, 2 float для uv
            const posOffset = 0;
            const texOffset = 2 * Float32Array.BYTES_PER_ELEMENT;

            // Настраиваем указатель для позиции вершины (обычно всегда есть)
            if (attribLocations.vertexPosition !== -1 && attribLocations.vertexPosition !== null) {
                gl.vertexAttribPointer(
                    attribLocations.vertexPosition, // location
                    2, // size (X, Y)
                    gl.FLOAT, // type
                    false, // normalized
                    stride, // stride (байт между вершинами)
                    posOffset // offset (смещение внутри вершины)
                );
            }

            // Настраиваем указатель для текстурных координат (если они есть в шейдере)
            // Проверяем и на -1, и на null, и на undefined для надежности
            if (typeof attribLocations.textureCoord !== 'undefined' && attribLocations.textureCoord !== -1 && attribLocations.textureCoord !== null) {
                gl.vertexAttribPointer(
                    attribLocations.textureCoord, // location
                    2, // size (U, V)
                    gl.FLOAT, // type
                    false, // normalized
                    stride, // stride
                    texOffset // offset
                );
            }
        }

        /**
         * Внутренний вспомогательный метод для отрисовки одного объекта с использованием basic шейдера (цвет).
         */
        _drawSingleObjectWebGLInternal(shaderInfo, x, y, width, height, rotationAngle, colorRGBA) {
            const gl = this.gl;
            // Проверяем только необходимые для этого метода locations
            if (!shaderInfo?.program || shaderInfo.uniformLocations?.modelViewMatrix === null || shaderInfo.uniformLocations?.color === null) {
                // console.warn("Renderer drawSingleObj: Missing required locations (modelViewMatrix or color).");
                return;
            }
            // Не используем useProgram здесь, предполагаем, что он вызван до цикла

            mat4.identity(this.modelViewMatrix);
            mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [x, y, 0]);
            if (rotationAngle) mat4.rotateZ(this.modelViewMatrix, this.modelViewMatrix, rotationAngle);
            mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [width, height, 1]);

            gl.uniformMatrix4fv(shaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);
            gl.uniform4fv(shaderInfo.uniformLocations.color, colorRGBA);

            gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
        }

        /**
         * Внутренний вспомогательный метод для отрисовки одного объекта с использованием texture шейдера.
         */
        _drawSingleTexturedObjectWebGLInternal(shaderInfo, texture, x, y, scaleX, scaleY, rotationAngle) {
            const gl = this.gl;
            // Проверяем только необходимые для этого метода locations
            if (!shaderInfo?.program || !texture || shaderInfo.uniformLocations?.modelViewMatrix === null || shaderInfo.uniformLocations?.sampler === null) {
                // console.warn("Renderer drawSingleTex: Missing required info (program, texture, modelViewMatrix, or sampler location).");
                return;
            }
            // Не используем useProgram здесь

            mat4.identity(this.modelViewMatrix);
            mat4.translate(this.modelViewMatrix, this.modelViewMatrix, [x, y, 0]);
            if (rotationAngle) mat4.rotateZ(this.modelViewMatrix, this.modelViewMatrix, rotationAngle);
            mat4.scale(this.modelViewMatrix, this.modelViewMatrix, [scaleX, scaleY, 1]);

            gl.uniformMatrix4fv(shaderInfo.uniformLocations.modelViewMatrix, false, this.modelViewMatrix);

            gl.activeTexture(gl.TEXTURE0); // Предполагаем использование юнита 0 для этого
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(shaderInfo.uniformLocations.sampler, 0); // Указываем читать из юнита 0

            gl.drawElements(gl.TRIANGLES, QUAD_INDICES.length, gl.UNSIGNED_SHORT, 0);
            // Не отвязываем текстуру здесь, вызывающий код должен сделать это после цикла
        }


        /**
         * Преобразует код ошибки WebGL в строку.
         * @param {number} err - Код ошибки WebGL (результат gl.getError()).
         * @returns {string} - Строковое представление ошибки.
         */
        glErrorToString(err) {
            const gl = this.gl; // Получаем контекст из свойства класса
            if (!gl) return "NO_GL_CONTEXT";

            // Используем константы из контекста gl
            switch (err) {
                case gl.NO_ERROR: return "NO_ERROR";
                case gl.INVALID_ENUM: return "INVALID_ENUM";
                case gl.INVALID_VALUE: return "INVALID_VALUE";
                case gl.INVALID_OPERATION: return "INVALID_OPERATION";
                case gl.INVALID_FRAMEBUFFER_OPERATION: return "INVALID_FRAMEBUFFER_OPERATION";
                case gl.OUT_OF_MEMORY: return "OUT_OF_MEMORY";
                case gl.CONTEXT_LOST_WEBGL: return "CONTEXT_LOST_WEBGL";
                default: return `Unknown WebGL error code ${err}`;
            }
        }

    } // --- Конец класса GameRenderer ---

    // Экспортируем класс в глобальное пространство имен
    window.GameRenderer = GameRenderer;
    console.log("GameRenderer class loaded and assigned to window.GameRenderer.");

})(); // --- Конец IIFE ---