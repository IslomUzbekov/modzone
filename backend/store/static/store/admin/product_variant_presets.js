;(() => {
	function addPresetPickers(container) {
		container.querySelectorAll('input[data-preset-picker]').forEach(input => {
			if (input.closest('.empty-form') || input.dataset.presetReady) {
				return
			}

			const template = document.getElementById(input.dataset.presetPicker)
			const picker = template.content.querySelector('select').cloneNode(true)
			const label = input.labels[0]?.textContent.trim()
			picker.setAttribute('aria-label', label
				? picker.options[0].textContent + ': ' + label.replace(/:$/, '')
				: picker.options[0].textContent)

			picker.addEventListener('change', () => {
				if (picker.value) {
					input.value = picker.value
					input.dispatchEvent(new Event('input', { bubbles: true }))
					picker.selectedIndex = 0
				}
			})

			input.after(' ', picker)
			input.dataset.presetReady = 'true'
		})
	}

	document.addEventListener('DOMContentLoaded', () => addPresetPickers(document))
	document.addEventListener('formset:added', event => addPresetPickers(event.target))
})()
