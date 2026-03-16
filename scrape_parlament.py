"""
Script per descarregar les transcripcions de comissions del Parlament de Catalunya.
Recorre les pàgines 1-7 del llistat, entra a cada sessió i descarrega els PDFs.
"""

import os
import re
import time
import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin

BASE_URL = "https://www.parlament.cat"
LIST_URL = BASE_URL + "/web/documentacio/transcripcions/transcripcions-comissions/index.html"
OUTPUT_DIR = "resultats"
DELAY = 1  # seconds between requests to be polite


def get_session_links(page_num: int) -> list[dict]:
    """Get all session links from a listing page."""
    url = f"{LIST_URL}?p_pagina={page_num}"
    print(f"[Pàgina {page_num}] Descarregant llistat: {url}")
    resp = requests.get(url, timeout=30)
    resp.raise_for_status()

    soup = BeautifulSoup(resp.content, "html.parser")
    ul = soup.find("ul", class_="elements_indentats")
    if not ul:
        print(f"  No s'ha trobat la llista a la pàgina {page_num}")
        return []

    links = []
    for li in ul.find_all("li"):
        a = li.find("a")
        if a and a.get("href"):
            href = a["href"]
            text = a.get_text(strip=True)
            full_url = urljoin(BASE_URL, href)
            links.append({"url": full_url, "title": text})

    print(f"  Trobats {len(links)} enllaços de sessions")
    return links


def get_pdf_links(session_url: str) -> list[str]:
    """Get all PDF links from a session detail page."""
    resp = requests.get(session_url, timeout=30)
    resp.raise_for_status()

    soup = BeautifulSoup(resp.content, "html.parser")
    pdf_links = []
    for a in soup.find_all("a", href=True):
        if a["href"].endswith(".pdf"):
            pdf_links.append(urljoin(BASE_URL, a["href"]))

    return pdf_links


def sanitize_filename(name: str) -> str:
    """Make a string safe for use as a filename."""
    name = name.replace("/", "-").replace("\\", "-")
    name = re.sub(r'[<>:"|?*]', "", name)
    name = name.strip(". ")
    # Truncate to avoid overly long filenames
    if len(name) > 150:
        name = name[:150]
    return name


def download_pdf(pdf_url: str, title: str) -> None:
    """Download a PDF file to the output directory."""
    filename = sanitize_filename(title) + ".pdf"
    filepath = os.path.join(OUTPUT_DIR, filename)

    if os.path.exists(filepath):
        print(f"    Ja existeix: {filename}")
        return

    print(f"    Descarregant: {filename}")
    resp = requests.get(pdf_url, timeout=60, stream=True)
    resp.raise_for_status()

    with open(filepath, "wb") as f:
        for chunk in resp.iter_content(chunk_size=8192):
            f.write(chunk)

    print(f"    OK ({os.path.getsize(filepath) / 1024:.0f} KB)")


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    total_downloaded = 0
    total_errors = 0

    for page_num in range(1, 8):
        sessions = get_session_links(page_num)
        time.sleep(DELAY)

        for session in sessions:
            print(f"  Entrant a: {session['title'][:80]}...")
            try:
                pdf_links = get_pdf_links(session["url"])
                time.sleep(DELAY)

                if not pdf_links:
                    print("    No s'han trobat PDFs")
                    continue

                for pdf_url in pdf_links:
                    try:
                        download_pdf(pdf_url, session["title"])
                        total_downloaded += 1
                    except Exception as e:
                        print(f"    ERROR descarregant PDF: {e}")
                        total_errors += 1

            except Exception as e:
                print(f"    ERROR accedint a la sessió: {e}")
                total_errors += 1

    print(f"\nFinalitzat! Descarregats: {total_downloaded}, Errors: {total_errors}")
    print(f"PDFs guardats a: {os.path.abspath(OUTPUT_DIR)}")


if __name__ == "__main__":
    main()
