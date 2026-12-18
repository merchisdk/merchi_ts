'use client';
import * as React from 'react'
import { useEffect, useState } from 'react';
import { isBoolean, isArray } from 'lodash';
import { FileListThumbnail } from './icons';
import { allowedFileTypes } from './utils';
import { formatUploadFileSize } from '../utils/formatUploadFileSize';
import DropzoneInput from './DropzoneInput';
import InputHiddenStatic from './InputHiddenStatic';
import VariationError from './VariationError';
import VariationLabel from './VariationLabel';
import { useFieldArray } from 'react-hook-form';
import { FaDownload, FaTimes } from 'react-icons/fa';
import { CgSpinner } from 'react-icons/cg';
import { useMerchiFormContext } from '../context/MerchiProductFormProvider';
import {
  choiceFromShapeResponse,
  previewFromShapeResponse,
  shapeChoiceLabel,
  shapeChoiceValue,
  shapeFormState,
  ShapeMode,
} from '../utils/shapeTemplate';

const SHAPE_MODE_COPY: Record<ShapeMode, { title: string; detail: string }> = {
  cutout: { title: 'Cutout', detail: 'Keeps the uploaded artwork' },
  silhouette: { title: 'Silhouette', detail: 'Background removed' },
};

interface PropsFileListItem {
  file: any;
  disabled?: boolean;
  doDelete?: () => void;
}

function FileListItem({ file, disabled, doDelete }: PropsFileListItem) {
  const fileSizeLabel = formatUploadFileSize(file);

  return (
    <li className='merchi-embed-form_uploaded-file-row'>
      <FileListThumbnail file={file} />
      <div className='merchi-embed-form_uploaded-file-meta'>
        <span className='merchi-embed-form_uploaded-file-name' title={file.name}>
          {file.name}
        </span>
        {fileSizeLabel ? (
          <span className='merchi-embed-form_uploaded-file-size'>{fileSizeLabel}</span>
        ) : null}
      </div>
      {!disabled && (
        <div className='merchi-embed-form_uploaded-file-actions'>
          {file.downloadUrl ? (
            <a
              className='merchi-embed-form_uploaded-file-action'
              href={file.downloadUrl}
              download
              aria-label={`Download ${file.name}`}
            >
              <FaDownload />
            </a>
          ) : null}
          {doDelete ? (
            <button
              type='button'
              className='merchi-embed-form_uploaded-file-action'
              onClick={doDelete}
              aria-label={`Remove ${file.name}`}
            >
              <FaTimes />
            </button>
          ) : null}
        </div>
      )}
    </li>
  );
}

interface VariationFilesListProps {
  disabled?: boolean;
  files: Array<any>;
  onRemove?: (index: number) => void;
}

function VariationFilesList({ disabled, files, onRemove }: VariationFilesListProps) {
  return (
    <ul className='merchi-embed-form_uploaded-files-list'>
      {files.map((f: any, i: number) => (
        <FileListItem
          key={`${f.id ?? i}-publicfile`}
          disabled={disabled}
          doDelete={onRemove ? () => onRemove(i) : undefined}
          file={f}
        />
      ))}
    </ul>
  );
}

function determineBoolean(value: any) {
  return isBoolean(value) ? value : value === 'true' ? true : false;
}

interface Props {
  disabled?: boolean;
  name: string;
  variation: any;
}

function VariationFileInput({ disabled, name, variation }: Props) {
  const { apiUrl, classNameFileUploadContainer, control, hookForm, product } =
    useMerchiFormContext();
  const inputName = `${name}.variationFiles`;
  const { variationField } = variation;
  const { allowFileMultiple, placeholder, required } = variationField;
  const { append, fields, remove } = useFieldArray({
    control,
    keyName: 'fileId',
    name: inputName,
    rules: { required },
  });
  const hasFiles = isArray(fields) && fields.length > 0;
  const [shapeMode, setShapeMode] = useState<ShapeMode>('cutout');
  const [shapePreviewUrl, setShapePreviewUrl] = useState('');
  const [shapeBusy, setShapeBusy] = useState(false);
  const [shapeError, setShapeError] = useState('');
  const _allowFileMultiple = determineBoolean(allowFileMultiple);
  const shape = shapeFormState(variationField, fields);
  const shapeFileId = shape.file?.id;
  const borderMm = shape.controls?.borderMm;

  useEffect(() => {
    if (!shape.ready || shapeFileId == null) {
      setShapePreviewUrl('');
      setShapeBusy(false);
      setShapeError('');
      const current = hookForm.getValues(`${name}.value`);
      if (shapeChoiceLabel(current)) hookForm.setValue(`${name}.value`, '');
      return undefined;
    }
    let cancelled = false;
    const base = String(apiUrl || '').endsWith('/') ? String(apiUrl) : `${apiUrl}/`;
    setShapeBusy(true);
    setShapeError('');
    fetch(`${base}public-files/${shapeFileId}/shape-template/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shapeMode,
        borderMm,
        nominalWidthMm: Number(product?.unitWidth) > 0 ? Number(product.unitWidth) : null,
      }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || 'Could not build the cut shape.');
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const choice = choiceFromShapeResponse(data, String(shapeFileId));
        setShapePreviewUrl(previewFromShapeResponse(data));
        if (choice) hookForm.setValue(`${name}.value`, shapeChoiceValue(choice));
      })
      .catch((error: any) => {
        if (cancelled) return;
        setShapePreviewUrl('');
        setShapeError(error?.message || 'Could not build the cut shape.');
      })
      .finally(() => {
        if (!cancelled) setShapeBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    apiUrl,
    borderMm,
    hookForm,
    name,
    product?.unitWidth,
    shape.ready,
    shapeFileId,
    shapeMode,
  ]);

  function handleUploadSuccess(fs: any) {
    if (_allowFileMultiple) {
      append(fs);
    } else {
      if (hasFiles) remove(0);
      append(fs);
    }
  }
  return (
    <div className={classNameFileUploadContainer}>
      <VariationLabel
        name={name}
        variationClassName='merchi-embed-form_input-file'
        variation={variation}
      />
      <div className='merchi-embed-form_file-upload-box'>
        <DropzoneInput
          accept={allowedFileTypes(variationField)}
          disabled={disabled}
          multiple={allowFileMultiple}
          onUploadSuccess={handleUploadSuccess}
          placeholder={placeholder || 'Drag and drop files here, or click to upload'}
        />
        {hasFiles ? (
          <VariationFilesList
            disabled={disabled}
            files={fields}
            onRemove={(index) => remove(index)}
          />
        ) : null}
      </div>
      <VariationError name={name} />
      {shape.visible && (
        <div className='merchi-shape-template'>
          <p className='merchi-shape-template-note'>{shape.note}</p>
          {shape.ready && shape.controls && (
            <>
              <div className='merchi-shape-template-modes' role='radiogroup' aria-label='Cut shape'>
                {shape.controls.modes.map((mode) => {
                  const copy = SHAPE_MODE_COPY[mode];
                  const selected = shapeMode === mode;
                  return (
                    <label
                      key={mode}
                      className={`merchi-shape-template-mode${selected ? ' is-selected' : ''}`}
                    >
                      <input
                        type='radio'
                        name={`${name}-shape-mode`}
                        checked={selected}
                        onChange={() => setShapeMode(mode)}
                      />
                      <span className='merchi-shape-template-mode-copy'>
                        <span className='merchi-shape-template-mode-title'>{copy.title}</span>
                        <span className='merchi-shape-template-mode-detail'>{copy.detail}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className='merchi-shape-template-preview' aria-live='polite'>
                {shapeBusy ? (
                  <div className='merchi-shape-template-loading'>
                    <CgSpinner className='animate_spin' aria-hidden='true' />
                    <span>Building the cut…</span>
                  </div>
                ) : null}
                {!shapeBusy && shapeError ? (
                  <div className='text-danger'>{shapeError}</div>
                ) : null}
                {!shapeBusy && shapePreviewUrl ? (
                  <img alt='Cut shape preview' src={shapePreviewUrl} />
                ) : null}
              </div>
            </>
          )}
        </div>
      )}
      <div className='uploaded-variation-files'>
        {fields.map((file: any, index: number) => (
          <InputHiddenStatic
            key={`${name}-file-key-${index}`}
            name={`${inputName}[${index}].id`}
            rules={{ required: true }}
            value={file.id}
          />
        ))}
      </div>
    </div>
  );
}

export default VariationFileInput;
