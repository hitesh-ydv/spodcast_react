# SpodBot Custom Python ML Model

Train locally in Python (`scikit-learn`), export compact sparse JSON weights to `backend/src/ml/bot_model.json`, and run inference directly inside Node (`api.spodcast.me`) with **~1 MB RAM and <1ms latency** — ideal for low-RAM VPS servers.

## Workflow
```bash
pip install -r requirements.txt
python train.py
```

Add more Hinglish/English examples to `dataset.json`, re-run `python train.py`, commit `backend/src/ml/bot_model.json`, and deploy.
