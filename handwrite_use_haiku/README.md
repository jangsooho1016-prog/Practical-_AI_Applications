# 손글씨 숫자 인식

마우스로 캔버스에 0~9 숫자를 그리면 학습된 머신러닝 모델이 추정 숫자와 예측 신뢰도(%)를 바로 보여 주는 Python Tkinter 데스크톱 GUI 앱입니다.
사전 학습된 모델 파일(`digit_model.pkl`, `scaler.pkl`)이 함께 포함되어 별도 학습 과정 없이 바로 실행할 수 있으며, 모델 파일이 없을 때는 자동으로 데이터를 증강해 새로 학습·저장합니다.

## 주요 기능

- **마우스 캔버스 입력**: 280×280 크기의 흰색 캔버스에 18px 브러시로 0~9 숫자를 자유롭게 그립니다.
- **즉시 예측 및 신뢰도 표시**: 마우스 버튼을 떼는 순간 자동으로 예측을 실행해 추정 숫자(`Digit`)와 예측 확률(`Confidence`, %)을 화면에 표시합니다.
- **사전 학습 모델 자동 로드**: 실행 폴더에 `digit_model.pkl`과 `scaler.pkl`이 있으면 즉시 불러와 대기 시간 없이 시작합니다.
- **자동 학습 및 회전 데이터 증강**: 모델 파일이 없으면 `scikit-learn`의 `load_digits`(8×8 손글씨 숫자 데이터셋)를 불러와 6개 각도(`-15°`, `-10°`, `-5°`, `+5°`, `+10°`, `+15°`)로 회전 증강(원본 포함 7배)한 뒤 `StandardScaler`로 정규화해 학습·저장합니다.
- **XGBoost / Gradient Boosting 자동 선택**: `xgboost`가 설치되어 있으면 `XGBClassifier`로 학습하고, 없을 경우 `scikit-learn`의 `GradientBoostingClassifier`로 자동 대체합니다.
- **캔버스 초기화**: `Clear Canvas` 버튼으로 그린 내용과 예측 결과를 한 번에 초기화합니다.

## 기술 스택

| 구분 | 사용한 것 |
| --- | --- |
| 언어 | Python 3 |
| 화면 (GUI) | `tkinter` (Python 표준 라이브러리) |
| 이미지 처리 | [Pillow](https://python-pillow.org/) (`PIL`) — 280×280 그레이스케일 캔버스 렌더링, 색상 반전, `LANCZOS` 8×8 축소 |
| 수치 연산 | [NumPy](https://numpy.org/) |
| 머신러닝 | [scikit-learn](https://scikit-learn.org/) (`load_digits`, `StandardScaler`, `GradientBoostingClassifier`), 선택 시 [XGBoost](https://xgboost.readthedocs.io/) (`XGBClassifier`) |
| 모델 직렬화 | Python `pickle` (`digit_model.pkl`, `scaler.pkl`) |

## 동작 방식

1. 280×280 흑백(`L`) 캔버스 이미지를 NumPy 배열로 변환합니다.
2. 흰 배경·검은 선을 반전(`255 - img`)하고 `0~1` 범위로 정규화합니다.
3. 학습 데이터 형식에 맞춰 `LANCZOS` 보간으로 `8×8` 크기로 축소한 뒤 64차원 벡터로 펼칩니다.
4. `scaler.pkl`(`StandardScaler`)로 스케일링한 뒤 `digit_model.pkl`의 `predict_proba()` 결과에서 가장 확률이 높은 숫자와 신뢰도를 표시합니다.

## 설치 및 실행

### 준비물

- **Python 3.8 이상** (`tkinter` 포함 — Windows·macOS 기본 설치에 포함되며, 일부 Linux 배포판에서는 `python3-tk` 패키지를 별도로 설치해야 합니다)
- **pip**

### 내려받기와 실행

```bash
git clone https://github.com/jangsooho1016-prog/Practical-_AI_Applications.git
cd Practical-_AI_Applications/handwrite_use_haiku
pip install -r requirements.txt
python main.py
```

`main.py`는 현재 작업 디렉터리에서 `digit_model.pkl`과 `scaler.pkl`을 찾으므로, 반드시 `handwrite_use_haiku` 폴더 안에서 실행해야 사전 학습된 모델을 불러옵니다.

### 모델 다시 학습하기

Python이나 `scikit-learn` 버전 차이로 기존 `.pkl` 파일을 불러오지 못하거나 모델을 새로 학습하고 싶다면 `digit_model.pkl`과 `scaler.pkl`을 삭제한 뒤 `python main.py`를 실행하세요. 더 빠른 학습을 원하면 `pip install xgboost`를 추가로 설치할 수 있습니다.

## 사용법

1. `python main.py`를 실행하면 `Handwritten Digit Recognition` 창(600×750)이 열립니다.
2. 흰색 캔버스 중앙에 마우스 왼쪽 버튼을 누른 채 0~9 숫자를 크게 그립니다.
3. 마우스 버튼을 떼면 하단에 예측 숫자(`Digit`)와 신뢰도(`Confidence`)가 표시됩니다. 여러 획으로 구성된 숫자는 획을 모두 그린 뒤 마지막 예측 결과를 확인하세요.
4. 새 숫자를 시험하려면 **Clear Canvas** 버튼을 눌러 캔버스를 지웁니다.

- 알려진 한계: 입력을 `8×8` 저해상도로 축소해 판별하고 `scikit-learn` 기본 `digits` 데이터셋으로 학습하므로, 캔버스 한쪽에 작게 그리거나 선이 너무 얇으면 인식률이 떨어질 수 있습니다. 캔버스 가운데에 큼직하게 그리면 가장 잘 인식됩니다.

## 폴더 구조

```text
main.py             Tkinter GUI, 이미지 전처리, 모델 학습·예측 코드
requirements.txt    필수 Python 패키지 목록 (numpy, pillow, scikit-learn)
digit_model.pkl     사전 학습된 손글씨 숫자 분류 모델
scaler.pkl          입력 특성 정규화용 StandardScaler
training.log        초기 모델 학습 실행 로그
README.md           프로젝트 설명 문서
```

## 다른 프로젝트

- [Practical-_AI_Applications (전체 목차)](../README.md)
- [상식 퀴즈 게임 (`quiz-game`)](../quiz-game/README.md)
- [Todo-Lite (`todo-lite`)](../todo-lite/README.md)
