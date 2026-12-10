;(() => {
	const variantSelector = 'input[name^="variants-"][name$="-color"]'
	const photoSelector = 'select[name^="images-"][name$="-color"]'

	function normalize(value) {
		return value.trim().replace(/\s+/g, ' ').toLowerCase()
	}

	function updatePhotoColors() {
		const colors = new Map()

		document.querySelectorAll(variantSelector).forEach(input => {
			const prefix = input.name.slice(0, -'color'.length)
			const deleted = document.querySelector(`input[name="${prefix}DELETE"]`)

			if (deleted?.checked) {
				return
			}

			const key = normalize(input.value)
			if (key && !colors.has(key)) {
				colors.set(key, input.value.trim())
			}
		})

		document.querySelectorAll(photoSelector).forEach(select => {
			const selected = select.value
			const generalLabel = select.options[0]?.textContent || 'Общие фотографии'

			select.replaceChildren(new Option(generalLabel, ''))
			;[...colors.entries()]
				.sort(([a], [b]) => a.localeCompare(b))
				.forEach(([key, label]) => {
					select.add(new Option(label, key))
				})

			if (colors.has(selected) || !selected) {
				select.value = selected
			}
		})
	}

	document.addEventListener('DOMContentLoaded', () => {
		updatePhotoColors()

		document.addEventListener('input', event => {
			if (event.target.matches(variantSelector)) {
				updatePhotoColors()
			}
		})

		document.addEventListener('change', event => {
			if (event.target.matches('input[name^="variants-"][name$="-DELETE"]')) {
				updatePhotoColors()
			}
		})

		// Django Admin adds inline forms dynamically.
		const observer = new MutationObserver(mutations => {
			const newRelevantField = mutations.some(mutation =>
				[...mutation.addedNodes].some(
					node =>
						node.nodeType === Node.ELEMENT_NODE &&
						(node.matches?.(variantSelector) ||
							node.matches?.(photoSelector) ||
							node.querySelector?.(variantSelector) ||
							node.querySelector?.(photoSelector)),
				),
			)

			if (newRelevantField) {
				updatePhotoColors()
			}
		})

		observer.observe(document.body, {
			childList: true,
			subtree: true,
		})
	})
})()
