# -*- coding: utf-8 -*-
import sys, os, importlib, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flask import Flask, render_template, jsonify, abort
from content.enhancements import ENHANCEMENTS
from content.config import QUIZ_API_URL

app = Flask(__name__)
N_CHAPTERS = 10

def load_ch(n):
    if not 1 <= n <= N_CHAPTERS:
        abort(404)
    return importlib.import_module(f'content.ch{n:02d}')

def public_quizzes(quizzes, api=None):
    """設定了後台網址時，網頁上的測驗資料不帶正確答案與解析（改由後台批改）"""
    if not (QUIZ_API_URL if api is None else api):
        return quizzes
    return {k: {'title': v['title'],
                'questions': [{'q': q['q'], 'options': q['options']} for q in v['questions']]}
            for k, v in quizzes.items()}

def apply_enhancements(slides, chapter_n):
    """將 enhancements.py 的內容合併到投影片清單"""
    ch_enh = ENHANCEMENTS.get(chapter_n, {})
    if not ch_enh:
        return slides
    result = []
    for slide in slides:
        sid = slide.get('id')
        if sid in ch_enh:
            s = copy.copy(slide)
            enh = ch_enh[sid]
            if 'video' in enh:
                s['video'] = enh['video']
            if 'html_append' in enh:
                s['html'] = s.get('html', '') + enh['html_append']
            if 'html_prepend' in enh:
                s['html'] = enh['html_prepend'] + s.get('html', '')
            result.append(s)
        else:
            result.append(slide)
    return result

@app.route('/')
def home():
    return render_template('home.html')

@app.route('/rubric')
def rubric():
    return render_template('rubric.html')

@app.route('/ch/<int:n>')
def chapter(n):
    ch = load_ch(n)
    slides = apply_enhancements(ch.SLIDES, n)
    return render_template('slides.html', chapter_n=n, home_url='/',
                           total_slides=len(slides), chapters=ch.CHAPTERS,
                           quiz_api=app.config.get('QUIZ_API_OVERRIDE', QUIZ_API_URL))

@app.route('/api/slides/<int:n>')
def api_slides(n):
    ch = load_ch(n)
    return jsonify(apply_enhancements(ch.SLIDES, n))

@app.route('/api/quizzes/<int:n>')
def api_quizzes(n):
    return jsonify(public_quizzes(load_ch(n).QUIZZES, app.config.get('QUIZ_API_OVERRIDE')))

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
