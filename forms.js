// Forms and quizzes Ellen made (written into the page by _worker.js). Marks a quiz here, and sends
// answers into the app's Supabase with the public browser key: anyone can send, nobody can read them.
const FORMS_URL = 'https://iecfolftpzyxgzovuwgz.supabase.co/rest/v1/rpc/send_form'
const FORMS_KEY = 'sb_publishable_teb2MU7lzt6bAzjuVuepQQ_GOxD1-wz'

document.querySelectorAll('form[data-form]').forEach((form) => {
  const questions = [...form.querySelectorAll('fieldset')], fields = [...form.elements].filter((e) => /^a\d+$/.test(e.name))
  const error = form.querySelector('.form-error'), button = form.querySelector('button'), done = form.querySelector('.form-done')
  const stop = (message, field) => { error.textContent = message; field?.setAttribute('aria-invalid', 'true'); field?.focus() }
  const picked = (q) => q.querySelector('input:checked')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    error.textContent = ''
    fields.forEach((f) => f.removeAttribute('aria-invalid'))
    const open = questions.find((q) => !picked(q))
    if (open) return stop('Please answer every question.', open.querySelector('input'))
    for (const f of fields) {
      const v = f.value.trim(), label = f.closest('label').querySelector('span').textContent
      if (f.required && (f.type === 'checkbox' ? !f.checked : !v)) return stop(`Please fill this in: ${label}`, f)
      if (f.type === 'email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return stop("That email doesn't look right. Can you check it?", f)
    }
    const score = questions.filter((q) => picked(q).value === q.dataset.correct).length

    if (fields.length && !form.elements.website.value) { // only bots fill that one in
      button.disabled = true
      try {
        const r = await fetch(FORMS_URL, {
          method: 'POST',
          headers: { apikey: FORMS_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ form: form.dataset.form, answers: fields.map((f) => (f.type === 'checkbox' ? (f.checked ? 'yes' : '') : f.value.trim())), score: questions.length ? score : null }),
          signal: AbortSignal.timeout(15000),
        })
        if (!r.ok) { const x = await r.json().catch(() => ({})); return stop(x.code === 'P0001' ? x.message : "That didn't go through. Please try again in a moment.") }
      } catch (err) {
        console.error(err)
        return stop("That didn't go through. Please try again in a moment.")
      } finally {
        button.disabled = false
      }
    }

    questions.forEach((q) => {
      q.querySelectorAll('label').forEach((l, i) => { if (String(i + 1) === q.dataset.correct) l.classList.add('right'); else if (l.querySelector('input').checked) l.classList.add('wrong') })
      q.querySelector('.why')?.removeAttribute('hidden')
      q.disabled = true
    })
    if (questions.length) {
      const best = JSON.parse(form.dataset.results).filter((x) => x.from <= score).sort((a, b) => b.from - a.from)[0]
      done.querySelector('.score').textContent = `${score} of ${questions.length} right.${best ? ` ${best.text}` : ''}`
    }
    fields.forEach((f) => { f.closest('label').hidden = true })
    button.hidden = true
    done.hidden = false
    done.focus({ preventScroll: true })
    done.scrollIntoView({ block: 'nearest' })
  })
})
