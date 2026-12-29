#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""產生後台批改用的答案檔 backend/quiz_answers.gs（含正確答案與解析）。

用法：python make_answers.py
產生的檔案貼到 Apps Script 專案的 quiz_answers 指令碼（見 backend/quiz_backend.gs 開頭說明）。
這個檔案已列在 .gitignore，不會上傳 GitHub；請不要把它放進 docs/。
修改測驗題目後要重跑一次、重新貼上，並在 Apps Script「管理部署作業」選「新版本」。"""
import json, os, re, sys
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')  # Windows 命令列也能顯示 ✅
from app import load_ch, N_CHAPTERS

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'backend', 'quiz_answers.gs')


def plain(html):
    """題目文字給統計表用：拿掉 HTML 標記"""
    return re.sub(r'<[^>]+>', '', html).replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&')


def main():
    answers = {}
    for n in range(1, N_CHAPTERS + 1):
        for key, quiz in load_ch(n).QUIZZES.items():
            qs = quiz['questions']
            answers[f'{n}/{key}'] = {
                't': f"第 {n} 章 {quiz['title']}",
                'a': [q['answer'] for q in qs],
                'e': [q.get('explain', '') for q in qs],
                'q': [plain(q['q'])[:120] for q in qs],
            }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    body = json.dumps(answers, ensure_ascii=False, indent=1)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('// 自動產生（python make_answers.py），請勿手動修改。含正確答案：不要分享、不要上傳 GitHub。\n')
        f.write('const ANSWERS = ' + body + ';\n')
    total = sum(len(v['a']) for v in answers.values())
    print(f'✅ 已產生 {OUT}：{len(answers)} 份測驗、{total} 題')


if __name__ == '__main__':
    main()
