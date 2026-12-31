.PHONY: build check apply revert status

build:
	python3 scripts/build.py

check:
	python3 scripts/check.py

apply: build
	python3 scripts/apply.py

revert:
	python3 scripts/apply.py --revert

status:
	python3 scripts/apply.py --status
