document.addEventListener('DOMContentLoaded', () => {
    // --- Элементы DOM ---
    const video = document.getElementById('camera-stream');
    const displayImage = document.getElementById('display-image');
    const captureButton = document.getElementById('capture-button');
    const fileInput = document.getElementById('file-input');
    const photoCanvas = document.getElementById('photo-canvas');
    const galleryTrigger = document.getElementById('gallery-trigger'); 

    const overlayText = document.getElementById('overlay-text');
    const overlayLabel = document.getElementById('overlay-label'); 
    
    // Элементы плашки
    const resultPanel = document.getElementById('result-panel');
    const resultText = document.getElementById('result-text');
    const resetButton = document.getElementById('reset-button');
    
    let currentStream = null;

    // --- НАСТРОЙКА ЦВЕТОВ И ТЕКСТА ---
    const ResultStates = {
        // Ключи должны совпадать с CLASS_NAMES из app.py: good_apple, bad_apple, not_apple
        good_apple: { text: "ЯБЛОКО ХОРОШЕЕ", class: "grade-good", activeTextColor: "#5E7D27" },
        bad_apple: { text: "ЯБЛОКО ПЛОХОЕ", class: "grade-bad", activeTextColor: "#9F2222" },
        not_apple: { text: "НЕ ЯБЛОКО", class: "grade-neutral", activeTextColor: "#EF9241" },
        ERROR: { text: "ОШИБКА СВЯЗИ", class: "grade-neutral", activeTextColor: "red" }
    };
    
    // ----------------------------------------------------------------
    // --- ФУНКЦИЯ 1: ЗАПУСК КАМЕРЫ (С ПРОВЕРКОЙ IP) ---
    // ----------------------------------------------------------------
    function startCamera() {
        // Скрываем плашку результатов
        resultPanel.classList.remove('show');
        resultPanel.classList.add('hidden');
        
        // Показываем кнопку захвата
        captureButton.style.display = 'flex';
        resetButton.style.display = 'none';

        const currentHost = window.location.hostname;
        // Добавьте сюда другие возможные локальные IP
        const safeHosts = ['localhost', '127.0.0.1', '0.0.0.0', '192.168.0.161']; 
        const isSafeContext = safeHosts.includes(currentHost) || currentHost === ''; // Пустой хост часто бывает на мобильных устройствах
        
        // Сброс потока
        if (currentStream) {
            currentStream.getTracks().forEach(track => track.stop());
            currentStream = null; 
        }
        
        // Визуальный сброс
        displayImage.style.display = 'none';
        video.style.display = 'block';
        overlayText.style.display = 'flex';
        if (overlayLabel) {
            overlayLabel.innerHTML = 'МЕСТО <br> ДЛЯ ВАШЕГО <br> ЯБЛОКА';
        }
        captureButton.disabled = false;
        
        if (isSafeContext) {
            // --- Локальный доступ: Пытаемся запустить камеру ---
            navigator.mediaDevices.getUserMedia({ 
                video: { facingMode: 'environment' } 
            })
            .then(stream => {
                currentStream = stream;
                video.srcObject = stream;
            })
            .catch(err => {
                // Если камера не запустилась, переключаем в режим галереи
                switchToGalleryOnlyMode('ОШИБКА КАМЕРЫ. Используйте галерею.');
            });
            
        } else {
            // --- Удаленный доступ: Блокируем камеру (Исправлена ошибка друга) ---
            switchToGalleryOnlyMode('КАМЕРА НЕДОСТУПНА. Используйте галерею.');
        }
    }

    function switchToGalleryOnlyMode(message) {
        video.style.display = 'none';
        displayImage.src = 'https://placehold.co/1080x1920/000/fff?text=ГАЛЕРЕЯ'; // Показываем черный фон
        displayImage.style.display = 'block'; 
        overlayText.style.display = 'none';
        
        // В этом режиме кнопка захвата становится неактивной
        captureButton.style.opacity = 0.5;
        captureButton.disabled = true; 
    }
    
    // --- ФУНКЦИЯ 2: ПОКАЗАТЬ РЕЗУЛЬТАТЫ И АНИМАЦИЯ ---
    function updateResultPanel(mainText, state, confidenceText = "") {
        // Прячем кнопку захвата, показываем кнопку сброса
        captureButton.style.display = 'none';
        resetButton.style.display = 'flex'; // Используем flex, чтобы стили применились

        // Устанавливаем текст и класс градиента
        // Объединяем основной текст и уверенность
        resultText.innerHTML = `${mainText} <span style="font-size: 0.7em; font-weight: normal;">${confidenceText}</span>`;

        // Удаляем все классы градиентов и добавляем нужный
        resultPanel.classList.remove('grade-good', 'grade-bad', 'grade-neutral');
        resultPanel.classList.add(state.class);

        // Устанавливаем обводку и текст кнопки в белый
        resetButton.style.color = 'white';
        resetButton.style.borderColor = 'white';

        // Обработка цвета текста кнопки при нажатии
        resetButton.onmousedown = resetButton.ontouchstart = () => {
            resetButton.style.color = state.activeTextColor;
        };
        resetButton.onmouseup = resetButton.ontouchend = () => {
            resetButton.style.color = 'white';
        };

        // Показываем плашку с анимацией
        resultPanel.classList.remove('hidden');
        setTimeout(() => {
            resultPanel.classList.add('show');
        }, 10);
    }
    
    // ----------------------------------------------------------------
    // --- ФУНКЦИЯ 3: ОТПРАВКА ДАННЫХ НА СЕРВЕР (ИНТЕГРАЦИЯ API) ---
    // ----------------------------------------------------------------
    async function sendClassificationRequest(fileBlob) {
        updateResultPanel('ОБРАБОТКА...', ResultStates.not_apple); // Состояние "Обработка"

        const formData = new FormData();
        formData.append('file', fileBlob, 'image.jpeg'); 

        // ИСПРАВЛЕНИЕ: Используем фиксированный localhost:5000, чтобы избежать проблем с IP/сетью Canvas
        const apiUrl = `http://localhost:5000/predict`;
        
        try {
            const response = await fetch(apiUrl, {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            if (response.ok) {
                // Успешный ответ от сервера
                const predictedClassKey = data.class; // 'good_apple', 'bad_apple', или 'not_apple'
                const resultState = ResultStates[predictedClassKey] || ResultStates.not_apple;
                
                const confidence = data.confidence || '';
                updateResultPanel(resultState.text, resultState, confidence);

            } else {
                // Ответ сервера с ошибкой
                updateResultPanel(`ОШИБКА API`, ResultStates.ERROR, data.error || response.statusText);
            }
        } catch (error) {
            // Ошибка соединения (сервер Flask недоступен)
            updateResultPanel(ResultStates.ERROR.text, ResultStates.ERROR, 'Проверьте Flask (порт 5000).');
            console.error('Fetch error:', error);
        }
    }


    // --- ФУНКЦИЯ 4: ЗАХВАТ ИЗОБРАЖЕНИЯ С КАМЕРЫ (СНЯТИЕ КАДРА) ---
    function capturePhoto() {
        // Установка размеров холста по размерам видеоэлемента
        photoCanvas.width = video.videoWidth;
        photoCanvas.height = video.videoHeight;
        
        // Отрисовка текущего кадра видео на холсте
        const context = photoCanvas.getContext('2d');
        context.drawImage(video, 0, 0, photoCanvas.width, photoCanvas.height);
        
        // Получение данных изображения
        displayImage.src = photoCanvas.toDataURL('image/jpeg');
        
        // ПЕРЕКЛЮЧЕНИЕ: Камера -> Изображение
        displayImage.style.display = 'block';
        video.style.display = 'none';
        overlayText.style.display = 'none'; // Скрываем overlay-text

        // ОСТАНОВКА ПОТОКА КАМЕРЫ
        if (currentStream) {
            currentStream.getTracks().forEach(track => track.stop());
            currentStream = null;
        }
    }

    // --- ОБРАБОТЧИКИ СОБЫТИЙ ---

    // Кнопка "Снять фото"
    captureButton.addEventListener('click', () => {
        if (captureButton.disabled || !currentStream) return;
        
        capturePhoto(); 
        
        // ОТПРАВКА СНИМКА НА СЕРВЕР 
        photoCanvas.toBlob(blob => {
            if (blob) {
                // Теперь используем реальный вызов API
                sendClassificationRequest(blob);
            }
        }, 'image/jpeg', 0.9);
        
        // УДАЛЕНА ЭМУЛЯЦИЯ СЛУЧАЙНОГО РЕЗУЛЬТАТА
    });

    // --- ФУНКЦИЯ 5: ЗАГРУЗКА ИЗОБРАЖЕНИЯ ИЗ ГАЛЕРЕИ ---
    function loadFromGallery(file) {
        if (!file) return;

        // ОСТАНОВКА ПОТОКА КАМЕРЫ (если работал)
        if (currentStream) {
            currentStream.getTracks().forEach(track => track.stop());
            currentStream = null;
        }

        const reader = new FileReader();
        reader.onload = function(e) {
            displayImage.src = e.target.result;
            
            // ПЕРЕКЛЮЧЕНИЕ: Камера -> Изображение
            displayImage.style.display = 'block';
            video.style.display = 'none';
            overlayText.style.display = 'none'; 
            
            // ОТПРАВКА ВЫБРАННОГО ФАЙЛА НА СЕРВЕР 
            sendClassificationRequest(file); 
            
            // УДАЛЕНА ЭМУЛЯЦИЯ СЛУЧАЙНОГО РЕЗУЛЬТАТА
        };
        reader.readAsDataURL(file);
    }
    
    // Выбор файла через <input type="file">
    fileInput.addEventListener('change', (event) => {
        loadFromGallery(event.target.files[0]);
    });
    
    // Кнопка-триггер для открытия галереи
    if (galleryTrigger) {
        galleryTrigger.addEventListener('click', () => {
            fileInput.click(); 
        });
    }

    // Кнопка "Сброс" (назад к камере)
    resetButton.addEventListener('click', startCamera);

    // --- ЗАПУСК ПРИЛОЖЕНИЯ ---
    startCamera();
});