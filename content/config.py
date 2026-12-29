# -*- coding: utf-8 -*-
# 隨堂測驗的登入與記分：照 backend/quiz_backend.gs 開頭的說明部署後，
# 把結尾是 /exec 的網址貼在引號裡，再重跑 python make_static.py。
# 留空時，測驗照舊在網頁上直接批改（答案在公開的網頁資料裡），沒有登入和記分。
# 填好網址後：學生可以登入記分；答案和解析只放在後台，網頁資料裡不再有答案。
QUIZ_API_URL = 'https://script.google.com/macros/s/AKfycbz47M77pySTEvE8UAN3WoC54deBeaa5s7G7rwO3nIxbwpzD8eg1BDVN_kYr5VcLtZbG/exec'
