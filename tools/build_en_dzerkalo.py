#!/usr/bin/env python3
"""dzerkalo-filtra.html -> en/dzerkalo-filtra.html
Same design and script; the page sends lang: 'en' to /api/dzerkalo, which answers in English
with the markers [FILTER] [HIDES] [REFRAME] (and, in a crisis, plain text with findahelpline.com)."""
from en_common import build, head

PAIRS = [
('<html lang="uk">', '<html lang="en">'),
('<title>Дзеркало фільтра | Крок за горизонт</title>',
 '<title>The Filter Mirror | Beyond the Horizon</title>\n' + head('dzerkalo-filtra.html', 'dzerkalo-filtra.html')),
('<meta name="description" content="Те, що ти думаєш про себе, фарбує все, що ти бачиш. Подивись, який фільтр стоїть на твоєму об\'єктиві.">',
 '<meta name="description" content="What you think about yourself colours everything you see. Take a look at the filter on your lens.">'),
('<h1>Дзеркало <em>фільтра</em></h1>', '<h1>The <em>Filter</em> Mirror</h1>'),
('<p class="sub">Те, що ти думаєш про себе, фарбує все, що ти бачиш. Подивись, який фільтр стоїть на твоєму об\'єктиві.</p>',
 '<p class="sub">What you think about yourself colours everything you see. Take a look at the filter on your lens.</p>'),
('placeholder="Напиши одну думку про себе, яка часто крутиться в голові. Наприклад: у мене все одно не вийде."',
 'placeholder="Write down one thought about yourself that keeps coming back. For example: it won\'t work out for me anyway."'),
('>Подивитись у дзеркало</button>', '>Look in the mirror</button>'),
('<p class="honest">Це не діагноз і не терапія. Це дзеркало, щоб побачити свій фільтр.</p>',
 '<p class="honest">This isn\'t a diagnosis or therapy. It\'s a mirror to help you see your filter.</p>'),
('<p>дивлюся у твій фільтр...</p>', '<p>looking into your filter...</p>'),
('<p>Це був один фільтр. А їх у тебе більше, і не всі помітні одразу. У формулі результату це компонент П, той, що тихо вирішує, що ти взагалі можеш побачити. Хочеш розібрати свої фільтри до кінця?</p>',
 '<p>That was one filter. You have more, and not all of them are easy to spot. In the Results Formula this is Beliefs: the part that quietly decides what you\'re even able to see. Want to look at all your filters?</p>'),
('>Пройти 7-хвилинний тест →</a>', '>Take the 7-minute test →</a>'),
('>подивитись інше переконання</button>', '>look at another belief</button>'),
('const QUIZ_URL = "/quiz-formula-rezultatu";', 'const QUIZ_URL = "/en/quiz-formula-rezultatu.html";'),
('body: JSON.stringify({ belief })', "body: JSON.stringify({ belief, lang: 'en' })"),
('showError("Дзеркало зараз не відповідає. Спробуй ще раз за хвилину.");',
 'showError("The mirror isn\'t responding right now. Please try again in a minute.");'),
('const filter = extract(text, "[ФІЛЬТР]", "[ХОВАЄ]");', 'const filter = extract(text, "[FILTER]", "[HIDES]");'),
('const hides = extract(text, "[ХОВАЄ]", "[ІНШИЙ КАДР]");', 'const hides = extract(text, "[HIDES]", "[REFRAME]");'),
('const reframe = extract(text, "[ІНШИЙ КАДР]", null);', 'const reframe = extract(text, "[REFRAME]", null);'),
('card("Твій фільтр", filter, false) +', 'card("Your filter", filter, false) +'),
('card("Що фільтр ховає", hides, false) +', 'card("What the filter hides", hides, false) +'),
('card("Той самий кадр, інший фільтр", reframe, true);', 'card("Same frame, different filter", reframe, true);'),
('resultEl.innerHTML = card("Дзеркало", text, false);', 'resultEl.innerHTML = card("Mirror", text, false);'),
]

build('dzerkalo-filtra.html', 'dzerkalo-filtra.html', PAIRS)
