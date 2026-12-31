.PHONY: build check install apply apply-legacy revert status

build:
	python3 scripts/build.py

check:
	python3 scripts/check.py

install: build
	python3 scripts/apply.py

apply: install

apply-legacy: build
	python3 scripts/apply.py --legacy-css

revert:
	python3 scripts/apply.py --revert

status:
	python3 scripts/apply.py --status
