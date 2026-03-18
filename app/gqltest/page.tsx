'use client';

import { useState, useEffect } from 'react';


export default function GqlTestPage() {
    // Page-level bucket configuration
    const defaultBucket = 'next';
    const logoBucket = 'common';
    
    // Helper function to format date as DD-MMM-YYYY HH:MM AM/PM
    const formatDate = (date: Date): string => {
        const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
        const day = String(date.getDate()).padStart(2, '0');
        const month = months[date.getMonth()];
        const year = date.getFullYear();
        let hours = date.getHours();
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12;
        hours = hours ? hours : 12;
        const hoursStr = String(hours).padStart(2, '0');
        return `${day}-${month}-${year} ${hoursStr}:${minutes} ${ampm}`;
    };
    
    const [tableName, setTableName] = useState('');
    const [buttonPressed, setButtonPressed] = useState(false);
    const [results, setResults] = useState<any[]>([]);
    const [photoFile, setPhotoFile] = useState<File | null>(null);
    const [resumeFile, setResumeFile] = useState<File | null>(null);
    const [attachmentType, setAttachmentType] = useState('');
    const [attachmentTypeOptions, setAttachmentTypeOptions] = useState<Array<{ lov_id: string; value: string }>>([]);
    const [uploadedFiles, setUploadedFiles] = useState<Array<{ fileName: string; url: string; uploadedAt: string; size?: number }>>([]);
    const [ksvLogo, setKsvLogo] = useState<string | null>(null);
    const [caLogo, setCalogo] = useState<string | null>(null);

    // Fetch all files from bucket on component mount
    useEffect(() => {
        const fetchBucketFiles = async () => {
            try {
                const response = await fetch(`/api/files/list?bucket=${defaultBucket}`);
                const data = await response.json();
                if (data.success) {
                    // Reformat dates to DD-MMM-YYYY HH:MM AM/PM
                    const formattedFiles = data.files.map((file: any) => ({
                        ...file,
                        uploadedAt: formatDate(new Date(file.uploadedAt))
                    }));
                    setUploadedFiles(formattedFiles);
                    console.log('Loaded files from bucket:', formattedFiles.length);
                } else {
                    console.error('Failed to load bucket files:', data.error);
                }
            } catch (err) {
                console.error('Error fetching bucket files:', err);
            }
        };
        
        const fetchLogos = async () => {
            try {
                const response = await fetch(`/api/files/list?bucket=${logoBucket}`);
                const data = await response.json();
                if (data.success) {
                    // Find and set logos from common bucket
                    const ksvFile = data.files.find((f: any) => f.fileName.toLowerCase().includes('ksv'));
                    const caFile = data.files.find((f: any) => f.fileName.toLowerCase().includes('ca'));
                    
                    if (ksvFile) setKsvLogo(ksvFile.url);
                    if (caFile) setCalogo(caFile.url);
                    console.log('Logos loaded from common bucket');
                } else {
                    console.error('Failed to load logos from common bucket:', data.error);
                }
            } catch (err) {
                console.error('Error fetching logos:', err);
            }
        };
        
        const fetchAttachmentTypeOptions = async () => {
            try {
                const query = `query GetAttachmentTypeLov {
                    common_lov_t(
                      where: {
                        field_name: { _eq: "Attachment Type" }
                        active_flag: { _eq: true }
                      }
                    ) {
                      lov_id
                      field_name
                      value
                      addl_value1
                    }
                }`;
                const response = await fetch('/api/graphql', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ query }),
                });
                const json = await response.json();
                if (json.data?.common_lov_t) {
                    setAttachmentTypeOptions(json.data.common_lov_t);
                    console.log('Attachment Type options loaded:', json.data.common_lov_t.length);
                } else {
                    console.error('Failed to load Attachment Type options');
                }
            } catch (err) {
                console.error('Error fetching Attachment Type options:', err);
            }
        };
        
        fetchBucketFiles();
        fetchLogos();
        fetchAttachmentTypeOptions();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        console.log('Table name:', tableName);
        // trigger a brief press animation
        setButtonPressed(true);
        setTimeout(() => setButtonPressed(false), 150);

        // Upload photo if selected
        if (photoFile) {
            const formData = new FormData();
            formData.append('file', photoFile);
            formData.append('bucket', defaultBucket);
            try {
                const uploadResponse = await fetch('/api/files/upload', {
                    method: 'POST',
                    body: formData,
                });
                const uploadData = await uploadResponse.json();
                console.log('Photo upload response:', uploadData);
                if (uploadData.success) {
                    console.log('Photo uploaded:', uploadData.fileName);
                    // Add to uploaded files list (append to existing)
                    setUploadedFiles((prev) => {
                        // Check if file already exists in list
                        const exists = prev.some(f => f.url === uploadData.url);
                        if (!exists) {
                            return [
                                ...prev,
                                {
                                    fileName: uploadData.fileName,
                                    url: uploadData.url,
                                    uploadedAt: formatDate(new Date()),
                                    size: uploadData.size,
                                },
                            ];
                        }
                        return prev;
                    });
                } else {
                    console.error('Photo upload failed:', uploadData);
                    alert('Photo upload failed: ' + (uploadData.details || uploadData.error || JSON.stringify(uploadData)));
                }
            } catch (err) {
                console.error('Photo upload error', err);
            }
        }

        // Upload resume if selected
        if (resumeFile) {
            const formData = new FormData();
            formData.append('file', resumeFile);
            formData.append('bucket', defaultBucket);
            try {
                const uploadResponse = await fetch('/api/files/upload', {
                    method: 'POST',
                    body: formData,
                });
                const uploadData = await uploadResponse.json();
                console.log('Resume upload response:', uploadData);
                if (uploadData.success) {
                    console.log('Resume uploaded:', uploadData.fileName);
                    // Add to uploaded files list (append to existing)
                    setUploadedFiles((prev) => {
                        // Check if file already exists in list
                        const exists = prev.some(f => f.url === uploadData.url);
                        if (!exists) {
                            return [
                                ...prev,
                                {
                                    fileName: uploadData.fileName,
                                    url: uploadData.url,
                                    uploadedAt: formatDate(new Date()),
                                    size: uploadData.size,
                                },
                            ];
                        }
                        return prev;
                    });
                } else {
                    console.error('Resume upload failed:', uploadData);
                    alert('Resume upload failed: ' + (uploadData.details || uploadData.error || JSON.stringify(uploadData)));
                }
            } catch (err) {
                console.error('Resume upload error', err);
            }
        }

        // perform GraphQL query after submit
        const query = `query GetLov($fieldNames: [String!]) {
            common_lov_t(
              where: {
                field_name: { _in: $fieldNames }
                active_flag: { _eq: true }
              }
            ) {
              lov_id
              field_name
              value
              addl_value1
            }
        }`;
        const variables = { fieldNames: [tableName] };

        try {
            // use internal API route; server-side env vars GQL_URL and GQL_PWD are consumed there
            const response = await fetch('/api/graphql', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query, variables }),
            });
            const json = await response.json();
            setResults(json.data?.common_lov_t || []);
        } catch (err) {
            console.error('GraphQL fetch error', err);
        }
    };


    return (
        <div style={{ padding: '20px' }}>
            {/* Header with Logos */}
            <div style={{ position: 'relative', marginBottom: '30px', padding: '20px', backgroundColor: '#f9f9f9', borderRadius: '8px', minHeight: '150px' }}>
                {/* KSV Logo - Left side, larger */}
                <div style={{ textAlign: 'left' }}>
                    {ksvLogo && (
                        <img src={ksvLogo} alt="KSVaas Logo" style={{ maxHeight: '140px', maxWidth: '350px', objectFit: 'contain' }} />
                    )}
                </div>
                {/* CA Logo - Right-most top corner */}
                <div style={{ position: 'absolute', top: '20px', right: '20px' }}>
                    {caLogo && (
                        <img src={caLogo} alt="CA Logo" style={{ maxHeight: '100px', maxWidth: '200px', objectFit: 'contain' }} />
                    )}
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <label htmlFor="fieldName" style={{ fontWeight: 'bold', color: '#1f2937' }}>Field Name <span style={{ color: 'red' }}>*</span></label>
                <input
                    id="fieldName"
                    type="text"
                    value={tableName}
                    onChange={(e) => setTableName(e.target.value)}
                    placeholder="Enter field name"
                    style={{ marginRight: '10px', padding: '5px', marginLeft: '10px' }}
                />
                <label htmlFor="photo" style={{ marginLeft: '20px', marginRight: '10px', fontWeight: 'bold', color: '#1f2937' }}>Photo <span style={{ color: 'red' }}>*</span></label>
                <input
                    id="photo"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                    style={{ marginRight: '10px' }}
                />
                {photoFile && <span style={{ marginRight: '10px', color: '#666' }}>{photoFile.name}</span>}
                <label htmlFor="attachmentType" style={{ marginLeft: '20px', marginRight: '10px', fontWeight: 'bold', color: '#1f2937' }}>Attachment Type <span style={{ color: 'red' }}>*</span></label>
                <select
                    id="attachmentType"
                    value={attachmentType}
                    onChange={(e) => setAttachmentType(e.target.value)}
                    style={{ marginRight: '10px', padding: '5px' }}
                >
                    <option value="">-- Select --</option>
                    {attachmentTypeOptions.map((option) => (
                        <option key={option.lov_id} value={option.lov_id}>
                            {option.value}
                        </option>
                    ))}
                </select>
                <label htmlFor="resume" style={{ marginLeft: '20px', marginRight: '10px', fontWeight: 'bold', color: '#1f2937' }}>Resume <span style={{ color: 'red' }}>*</span></label>
                <input
                    id="resume"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                    style={{ marginRight: '10px' }}
                />
                {resumeFile && <span style={{ marginRight: '10px', color: '#666' }}>{resumeFile.name}</span>}
                <button
                    type="submit"
                    style={{
                        padding: '5px 15px',
                        transition: 'transform 0.1s',
                        transform: buttonPressed ? 'scale(0.95)' : 'scale(1)'
                    }}
                >
                    Submit
                </button>
            </form>

            {uploadedFiles.length > 0 && (
                <div className="mt-6">
                    <h2 className="text-xl font-semibold mb-4">Uploaded Files</h2>
                    <div className="overflow-x-auto">
                        <table className="min-w-full border-collapse">
                            <thead>
                                <tr className="bg-blue-200">
                                    <th className="px-4 py-2 border">File Name</th>
                                    <th className="px-4 py-2 border">Size</th>
                                    <th className="px-4 py-2 border">Uploaded At</th>
                                    <th className="px-4 py-2 border">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {uploadedFiles.map((f, idx) => (
                                    <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-blue-50'}>
                                        <td className="px-4 py-2 border">
                                            <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                                                {f.fileName}
                                            </a>
                                        </td>
                                        <td className="px-4 py-2 border">{f.size ? `${(f.size / 1024).toFixed(2)} KB` : 'N/A'}</td>
                                        <td className="px-4 py-2 border">{f.uploadedAt}</td>
                                        <td className="px-4 py-2 border">
                                            <a href={f.url} download className="text-blue-600 underline">
                                                Download
                                            </a>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {results.length > 0 && (
                <div className="mt-6">
                    <h2 className="text-xl font-semibold mb-4">Query Results</h2>
                    <div className="overflow-x-auto">
                      <table className="min-w-full border-collapse">
                        <thead>
                          <tr className="bg-gray-200">
                            <th className="px-4 py-2 border">lov_id</th>
                            <th className="px-4 py-2 border">field_name</th>
                            <th className="px-4 py-2 border">value</th>
                            <th className="px-4 py-2 border">addl_value1</th>
                          </tr>
                        </thead>
                        <tbody>
                          {results.map((r, idx) => (
                            <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                              <td className="px-4 py-2 border">{r.lov_id}</td>
                              <td className="px-4 py-2 border">{r.field_name}</td>
                              <td className="px-4 py-2 border">{r.value}</td>
                              <td className="px-4 py-2 border">{r.addl_value1}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                </div>
            )}
        </div>
    );
}