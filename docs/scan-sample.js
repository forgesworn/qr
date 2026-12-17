import { decodeCompact, encode } from './qr-module/index.js'

const panel = document.querySelector('.sample')
const canvas = panel.querySelector('canvas')
const context = canvas.getContext('2d', { willReadFrequently: true })
const choices = panel.querySelectorAll('button')
const output = panel.querySelector('output')
const ticket = encode('TICKET-0427', { ecc: 'H' })

function show(choice) {
  for (const button of choices) button.setAttribute('aria-pressed', String(button === choice))
  const inverted = choice.textContent === 'Inverted'
  const damaged = choice.textContent === 'Damaged'
  const paper = inverted ? '#103a32' : '#faf8e9'
  const ink = inverted ? '#faf8e9' : '#103a32'
  const unit = 10
  const side = ticket.size * unit

  // The decoder gets the same rotated, scratched or inverted pixels as the visitor.
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.save()
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate((damaged ? -5 : inverted ? 6 : -11) * Math.PI / 180)
  context.translate(-side / 2, -side / 2)
  context.fillStyle = paper
  context.fillRect(-40, -40, side + 80, side + 80)
  context.fillStyle = ink
  for (let i = 0; i < ticket.modules.length; i++) {
    if (ticket.modules[i]) context.fillRect(i % ticket.size * unit, Math.floor(i / ticket.size) * unit, unit, unit)
  }
  if (damaged) {
    context.strokeStyle = paper
    context.lineWidth = 15
    context.beginPath()
    context.moveTo(0, side * 0.65)
    context.lineTo(side * 0.55, side * 0.47)
    context.lineTo(side, side * 0.51)
    context.stroke()
  }
  context.restore()
  const result = decodeCompact(context.getImageData(0, 0, canvas.width, canvas.height))
  output.textContent = result ? `Read locally · ${result.text}` : 'No readable QR code'
  output.classList.toggle('success', Boolean(result))
}

if (context) {
  for (const button of choices) button.addEventListener('click', () => show(button))
  show(choices[0])
  panel.hidden = false
}
