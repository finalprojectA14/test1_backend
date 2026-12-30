"""Machine-learning predictions for TaskNest.

* features.py – turns tasks, projects and reviews into model inputs (shared by the API and by training).
* model.py    – loads a trained model (a small JSON file) and makes predictions in pure Python.
* service.py  – reads the database and answers the /api/ai endpoints.

Training lives outside the app, in backend/ml (it needs scikit-learn; the API does not).
"""
