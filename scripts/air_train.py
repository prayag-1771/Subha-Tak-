# Trains the air model exactly as SageMaker's built-in XGBoost 1.7 container would, on this computer.
# train-air.mjs uses it only while the AWS account has no SageMaker training quota; SageMaker still serves the model.
#
#   python scripts/air_train.py <data dir with train/ and validation/> '<hyperparameters as JSON>'
#
# Writes <dir>/model.tar.gz holding "xgboost-model", the file the SageMaker XGBoost container loads.
import json
import os
import sys
import tarfile

import numpy as np
import xgboost as xgb

data, hp = sys.argv[1], json.loads(sys.argv[2])


def load(name):
    a = np.loadtxt(os.path.join(data, name, f"{name}.csv"), delimiter=",", ndmin=2)
    return xgb.DMatrix(a[:, 1:], label=a[:, 0])


train, validation = load("train"), load("validation")
rounds, stop = int(hp.pop("num_round")), int(hp.pop("early_stopping_rounds"))
booster = xgb.train(hp, train, num_boost_round=rounds, evals=[(train, "train"), (validation, "validation")], early_stopping_rounds=stop, verbose_eval=False)
model = os.path.join(data, "xgboost-model")
booster.save_model(model)
with tarfile.open(os.path.join(data, "model.tar.gz"), "w:gz") as t:
    t.add(model, arcname="xgboost-model")
rmse = float(booster.eval(validation, "validation").split(":")[-1])
print(json.dumps({"validationRmse": rmse, "bestIteration": booster.best_iteration, "xgboost": xgb.__version__}))
