const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadBtn = document.getElementById('uploadBtn');
const resultsList = document.getElementById('resultsList');
const totalCount = document.getElementById('totalCount');
const successCount = document.getElementById('successCount');

let selectedFiles = [];
let processedCount = 0;
let successfulCount = 0;

// Drag and drop
dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('active');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('active');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('active');
    handleFiles(e.dataTransfer.files);
});

dropZone.addEventListener('click', () => {
    fileInput.click();
});

fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
});

function handleFiles(files) {
    selectedFiles = Array.from(files);
    uploadBtn.disabled = selectedFiles.length === 0;
    
    if (selectedFiles.length > 0) {
        uploadBtn.innerHTML = `⬆️ Upload & Process (${selectedFiles.length} file${selectedFiles.length > 1 ? 's' : ''})`;
    }
}

uploadBtn.addEventListener('click', async () => {
    if (selectedFiles.length === 0) return;

    uploadBtn.disabled = true;
    uploadBtn.innerHTML = '<span class="spinner"></span> Processing...';

    if (resultsList.querySelector('.empty-state')) {
        resultsList.innerHTML = '';
    }

    for (const file of selectedFiles) {
        await processFile(file);
    }

    uploadBtn.disabled = false;
    uploadBtn.innerHTML = '⬆️ Upload & Process';
    selectedFiles = [];
    fileInput.value = '';
});

async function processFile(file) {
    const jobId = 'test_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    
    const resultDiv = document.createElement('div');
    resultDiv.className = 'result-item processing';
    resultDiv.innerHTML = `
        <h3><span class="spinner"></span> Processing: ${file.name}</h3>
        <div class="result-details">
            <div class="detail-row">
                <div class="detail-label">Status:</div>
                <div class="detail-value">Uploading...</div>
            </div>
        </div>
    `;
    resultsList.insertBefore(resultDiv, resultsList.firstChild);

    try {
        // Step 1: Upload file
        const formData = new FormData();
        formData.append('file', file);
        formData.append('language_hint', 'en+hi');

        const uploadResponse = await fetch('/v1/prescriptions/digitize', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer test_token'
            },
            body: formData
        });

        if (!uploadResponse.ok) {
            const errorData = await uploadResponse.json();
            throw new Error(errorData.error || 'Upload failed');
        }

        const uploadData = await uploadResponse.json();
        const actualJobId = uploadData.job_id;

        resultDiv.innerHTML = `
            <h3>📤 Uploaded: ${file.name}</h3>
            <div class="result-details">
                <div class="detail-row">
                    <div class="detail-label">Job ID:</div>
                    <div class="detail-value">${actualJobId}</div>
                </div>
                <div class="detail-row">
                    <div class="detail-label">Status:</div>
                    <div class="detail-value"><span class="spinner"></span> Polling for results...</div>
                </div>
            </div>
        `;

        // Step 2: Poll for results
        let attempts = 0;
        const maxAttempts = 30; // 60 seconds max

        while (attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 2000));
            attempts++;

            const statusResponse = await fetch(`/v1/prescriptions/jobs/${actualJobId}`, {
                headers: {
                    'Authorization': 'Bearer test_token'
                }
            });

            const statusData = await statusResponse.json();

            if (statusData.status === 'completed') {
                processedCount++;
                successfulCount++;
                totalCount.textContent = processedCount;
                successCount.textContent = successfulCount;

                const confidenceClass = statusData.confidence_score >= 0.85 ? 'high' : statusData.confidence_score >= 0.65 ? 'medium' : 'low';
                const stageClass = statusData.extraction_stage?.includes('ocr_original') ? 'stage1' : 
                                  statusData.extraction_stage?.includes('preprocessed') ? 'stage2' :
                                  statusData.extraction_stage?.includes('multimodal') ? 'stage3' : 'manual';

                let medicationsHtml = '';
                if (statusData.medications && statusData.medications.length > 0) {
                    medicationsHtml = '<div class="medications-list">';
                    statusData.medications.forEach(med => {
                        medicationsHtml += `
                            <div class="medication-item">
                                <strong>${med.medicine_name}</strong> • ${med.dosage || 'N/A'} • ${med.frequency || 'N/A'}
                            </div>
                        `;
                    });
                    medicationsHtml += '</div>';
                }

                resultDiv.className = 'result-item success';
                resultDiv.innerHTML = `
                    <h3>✅ ${file.name}</h3>
                    <div class="extraction-stage ${stageClass}">${statusData.extraction_stage || 'unknown'}</div>
                    <div class="result-details">
                        <div class="detail-row">
                            <div class="detail-label">Patient:</div>
                            <div class="detail-value">${statusData.patient_name || 'N/A'}</div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">Doctor:</div>
                            <div class="detail-value">${statusData.doctor_name || 'N/A'}</div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">Date:</div>
                            <div class="detail-value">${statusData.date || 'N/A'}</div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">Confidence:</div>
                            <div class="detail-value">
                                <span class="confidence ${confidenceClass}">${(statusData.confidence_score * 100).toFixed(1)}%</span>
                            </div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">LLM Provider:</div>
                            <div class="detail-value">${statusData.llm_provider_used || 'N/A'}</div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">Processing Time:</div>
                            <div class="detail-value">${statusData.processing_ms || 0}ms</div>
                        </div>
                        <div class="detail-row">
                            <div class="detail-label">Extraction Method:</div>
                            <div class="detail-value">${statusData.extraction_method || 'N/A'}</div>
                        </div>
                        ${medicationsHtml}
                    </div>
                `;
                return;
            } else if (statusData.status === 'failed') {
                processedCount++;
                totalCount.textContent = processedCount;

                resultDiv.className = 'result-item error';
                resultDiv.innerHTML = `
                    <h3>❌ ${file.name}</h3>
                    <div class="result-details">
                        <div class="detail-row">
                            <div class="detail-label">Error:</div>
                            <div class="detail-value">${statusData.error_message || 'Unknown error'}</div>
                        </div>
                    </div>
                `;
                return;
            }
        }

        // Timeout
        processedCount++;
        totalCount.textContent = processedCount;
        resultDiv.className = 'result-item error';
        resultDiv.innerHTML = `
            <h3>⏱️ ${file.name}</h3>
            <div class="result-details">
                <div class="detail-row">
                    <div class="detail-label">Status:</div>
                    <div class="detail-value">Processing timeout (>60 seconds)</div>
                </div>
            </div>
        `;

    } catch (error) {
        processedCount++;
        totalCount.textContent = processedCount;

        resultDiv.className = 'result-item error';
        resultDiv.innerHTML = `
            <h3>❌ ${file.name}</h3>
            <div class="result-details">
                <div class="detail-row">
                    <div class="detail-label">Error:</div>
                    <div class="detail-value">${error.message}</div>
                </div>
            </div>
        `;
    }
}
