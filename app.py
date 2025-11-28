# app.py

import os
from flask import Flask, request, jsonify
from flask_cors import CORS
import torch
from torchvision import models, transforms
from PIL import Image
import torch.nn as nn
import io

app = Flask(__name__)

CORS(app, resources={r"/*": {"origins": "*"}})

# --- 1. ПУТЬ К МОДЕЛИ И НАСТРОЙКИ ---
MODEL_PATH = 'best_apple_classifier.pth'
NUM_CLASSES = 3
# Убедитесь, что порядок классов совпадает с порядком в ImageFolder, который вы использовали!
CLASS_NAMES = ['bad_apple', 'good_apple', 'not_apple'] 
# На сервере используем CPU, чтобы не требовать дорогую видеокарту
device = torch.device("cpu") 

# --- 2. ОПРЕДЕЛЕНИЕ ТРАНСФОРМАЦИЙ ---
# Трансформации ДОЛЖНЫ быть идентичны тем, что использовались для валидации в Colab
data_transforms = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
])

# --- 3. ЗАГРУЗКА МОДЕЛИ ---
def load_model():
    if not os.path.exists(MODEL_PATH):
        print(f"ОШИБКА: Файл модели {MODEL_PATH} не найден. Убедитесь, что он лежит рядом с app.py.")
        return None
        
    # Загружаем ту же архитектуру
    model = models.mobilenet_v2(weights=None) 

    # Восстанавливаем последний слой точно так же, как и в Colab
    # Если вы использовали другую архитектуру, нужно изменить этот блок
    input_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.2, inplace=False),
        nn.Linear(input_features, NUM_CLASSES)
    )

    # Загружаем сохраненные веса (state_dict)
    model.load_state_dict(torch.load(MODEL_PATH, map_location=device))
    model.eval() # Переводим модель в режим оценки
    return model.to(device)

model = load_model()

if model is None:
    print("КРИТИЧЕСКАЯ ОШИБКА: Модель не загружена. Проверьте путь к файлу .pth.")
    exit() # Останавливаем приложение, если модель не загрузилась

# --- 4. МАРШРУТ API ДЛЯ КЛАССИФИКАЦИИ ---
@app.route('/predict', methods=['POST'])
def predict():
    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400

    try:
        # Открываем изображение из потока и применяем трансформации
        # Используем io.BytesIO для работы с загруженным файлом
        image = Image.open(io.BytesIO(file.read())).convert('RGB')
        tensor_image = data_transforms(image).unsqueeze(0).to(device)
        
        # Предсказание
        with torch.no_grad():
            outputs = model(tensor_image)
            probabilities = torch.nn.functional.softmax(outputs, dim=1)[0]
            
            # Получаем класс с максимальной вероятностью
            confidence, predicted_index = torch.max(probabilities, 0)
            
            predicted_class = CLASS_NAMES[predicted_index.item()]
            confidence_percentage = confidence.item() * 100

        return jsonify({
            'class': predicted_class,
            'confidence': f'{confidence_percentage:.2f}%'
        })

    except Exception as e:
        # Возвращаем ошибку в случае проблемы с обработкой изображения
        return jsonify({'error': f'Ошибка обработки: {str(e)}'}), 500

if __name__ == '__main__':
    # Включаем режим отладки для локальной разработки
    app.run(debug=True, host='0.0.0.0', port=5000)