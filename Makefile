.PHONY: review-preview review

review-preview:
	@python3 scripts/review.py --preview

review:
	@python3 scripts/review.py
