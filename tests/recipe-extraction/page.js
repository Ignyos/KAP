const form = document.getElementById('form');
const keyInput = document.getElementById('key');
const modelInput = document.getElementById('model');
const sourceInput = document.getElementById('source');
const urlInput = document.getElementById('url');
const fileInput = document.getElementById('file');
const tagsInput = document.getElementById('tags');
const submit = document.getElementById('submit');
const status = document.getElementById('status');
const metadata = document.getElementById('metadata');
const output = document.getElementById('response');

function updateSource() {
  const isFile = sourceInput.value === 'file';
  document.getElementById('url-source').hidden = isFile;
  document.getElementById('file-source').hidden = !isFile;
  urlInput.disabled = isFile;
  urlInput.required = !isFile;
  fileInput.disabled = !isFile;
  fileInput.required = isFile;
}

sourceInput.addEventListener('change', updateSource);
updateSource();

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.includes(',')) {
        reject(new Error('Invalid file data'));
        return;
      }
      resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('Unable to read file'));
    reader.onabort = () => reject(new Error('File read cancelled'));
    reader.readAsDataURL(file);
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const key = keyInput.value.trim();
  const model = modelInput.value.trim();
  const url = urlInput.value.trim();
  const isFile = sourceInput.value === 'file';
  const file = isFile ? fileInput.files[0] : null;
  const tags = tagsInput.value.split(/\r?\n/).map((tag) => tag.trim()).filter(Boolean);
  metadata.textContent = '';
  output.textContent = '';
  if (!key || !/^[a-zA-Z0-9._-]+$/.test(model)) {
    status.textContent = 'Enter a key and a valid model ID.';
    return;
  }
  let mimeType;
  if (isFile) {
    const mimeTypes = {
      txt: 'text/plain', pdf: 'application/pdf', doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp'
    };
    const extension = file && file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
    mimeType = Object.hasOwn(mimeTypes, extension) ? mimeTypes[extension] : null;
    if (!file || !mimeType || file.size === 0 || file.size > 14 * 1024 * 1024) {
      status.textContent = 'Select a nonempty TXT, PDF, DOC, DOCX, JPG, PNG, WEBP, or BMP file no larger than 14 MiB.';
      return;
    }
  } else {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      status.textContent = 'Enter a valid public HTTP or HTTPS URL.';
      return;
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
      status.textContent = 'Enter a public HTTP or HTTPS URL without credentials.';
      return;
    }
  }

  keyInput.value = '';
  submit.disabled = true;
  status.textContent = isFile ? 'Reading the selected file...' : 'Waiting for Google...';
  const redact = (text) => text.split(key).join('[redacted]');
  try {
    const parts = [{ text: RecipeExtraction.buildPrompt(isFile ? null : url, tags) }];
    if (isFile) {
      let data;
      try {
        data = await readFileAsBase64(file);
      } catch {
        status.textContent = 'Could not read the selected file. Select it again and retry.';
        return;
      }
      parts.push({ inlineData: { mimeType, data } });
    }
    const body = { contents: [{ parts }] };
    if (!isFile) body.tools = [{ url_context: {} }];
    const requestBody = JSON.stringify(body);
    if (isFile && new TextEncoder().encode(requestBody).length > 20_000_000) {
      status.textContent = 'The encoded request exceeds this test’s 20 MB limit. Use a smaller file or fewer tags.';
      return;
    }
    status.textContent = 'Waiting for Google...';
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: requestBody
    });
    if (!response.ok) {
      let errorBody;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = null;
      }
      status.textContent = RecipeExtraction.formatApiError(response.status, errorBody, key);
      return;
    }
    let data;
    try {
      data = await response.json();
    } catch {
      status.textContent = 'Google returned an invalid JSON API response.';
      return;
    }
    const result = RecipeExtraction.inspectResponse(data, isFile ? null : url);
    status.textContent = redact([
      result.errors.length ? 'INVALID / UNCONFIRMED' : isFile
        ? 'Valid shape; compare every field with the file. File content and extraction accuracy are not verified.'
        : 'Valid shape and retrieval confirmed; compare every field with the source.',
      ...result.errors.map((error) => `Error: ${error}`),
      ...result.warnings.map((warning) => `Warning: ${warning}`)
    ].join('\n'));
    metadata.textContent = redact(JSON.stringify({
      retrieval: isFile ? 'Not applicable to file input.' : result.attempts,
      usage: result.usage
    }, null, 2));
    output.textContent = redact(result.text || '(No model text returned.)');
  } catch {
    status.textContent = 'Request failed. Check your network connection and browser access to the Gemini API before retrying.';
  } finally {
    submit.disabled = false;
  }
});
