'use client';
import * as React from 'react'
import { useEffect, useRef, useState } from 'react';
import { isBoolean, isArray } from 'lodash';
import { FileListThumbnail } from './icons';
import { allowedFileTypes } from './utils';
import { formatUploadFileSize } from '../utils/formatUploadFileSize';
import DropzoneInput from './DropzoneInput';
import InputHiddenStatic from './InputHiddenStatic';
import VariationError from './VariationError';
import VariationLabel from './VariationLabel';
import { useController, useFieldArray } from 'react-hook-form';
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
  withPreservedUploadSize,
} from '../utils/shapeTemplate';
import {
  apiBase,
  defaultUploadSize,
  fitUploadSize,
  formatMm,
  isUnmeasurableResponse,
  measureArtworkEnabled,
  measurementAspectRatio,
  parseUploadSize,
  postJson,
  sizeIncludesBorder,
  uploadAspectLocked,
  uploadDisplayHelpers,
  uploadSizeBounds,
  uploadSizeError,
  uploadSizeLabel,
  writeMeasuredUploadValue,
} from '../utils/artworkSize';
import { stepInDisplayUnit } from '../utils/area';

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
  const {
    apiUrl,
    classNameFileUploadContainer,
    classNameInput,
    control,
    getQuote,
    hookForm,
    product,
  } = useMerchiFormContext();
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
  const measuringOn = measureArtworkEnabled(variationField);
  const [shapeMode, setShapeMode] = useState<ShapeMode>('cutout');
  const [shapePreviewUrl, setShapePreviewUrl] = useState('');
  const [shapeBusy, setShapeBusy] = useState(false);
  const [shapeError, setShapeError] = useState('');
  const [measureBusy, setMeasureBusy] = useState(false);
  const [unmeasurable, setUnmeasurable] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [sizeError, setSizeError] = useState('');
  const aspectRatioRef = useRef(aspectRatio);
  aspectRatioRef.current = aspectRatio;
  useController({
    name: `${name}.value`,
    control,
    rules: {
      validate: (value: string) => {
        if (!measureArtworkEnabled(variationField)) return true;
        const files = hookForm.getValues(inputName);
        if (!Array.isArray(files) || !files.length) return true;
        return uploadSizeError(variationField, value, {
          aspectRatio: aspectRatioRef.current,
        }) || true;
      },
    },
  });
  const _allowFileMultiple = determineBoolean(allowFileMultiple);
  const shape = shapeFormState(variationField, fields);
  const shapeFileId = shape.file?.id;
  const measureFile = hasFiles && fields.length === 1 ? fields[0] : null;
  const measureFileId = (measureFile as { id?: string } | null)?.id;
  const borderMm = shape.controls?.borderMm;
  const includesBorder = sizeIncludesBorder(variationField);
  const display = uploadDisplayHelpers(variationField);
  const bounds = uploadSizeBounds(variationField);
  const ratioLocked = uploadAspectLocked(variationField, aspectRatio) && !unmeasurable;
  const seenMeasureKey = useRef<string>('');
  const widthRef = useRef(width);
  const heightRef = useRef(height);
  widthRef.current = width;
  heightRef.current = height;

  const quoteSoon = () => {
    Promise.resolve().then(() => getQuote());
  };

  const writeValue = (next: string, quote = true) => {
    hookForm.setValue(`${name}.value`, next, { shouldDirty: true, shouldValidate: true });
    if (quote) quoteSoon();
  };

  const applySize = (
    widthMm: number,
    heightMm: number,
    currentValue?: any,
    quote = true,
  ) => {
    setWidth(String(Number(display.toDisplay(widthMm).toFixed(4))));
    setHeight(String(Number(display.toDisplay(heightMm).toFixed(4))));
    const current = currentValue !== undefined
      ? currentValue
      : hookForm.getValues(`${name}.value`);
    const next = writeMeasuredUploadValue(current, widthMm, heightMm);
    writeValue(next, quote);
    setSizeError(uploadSizeError(variationField, next, { aspectRatio }) || '');
  };

  useEffect(() => {
    if (!shape.ready || shapeFileId == null) {
      setShapePreviewUrl('');
      setShapeBusy(false);
      setShapeError('');
      if (!measuringOn) {
        const current = hookForm.getValues(`${name}.value`);
        if (shapeChoiceLabel(current)) hookForm.setValue(`${name}.value`, '');
      }
      return undefined;
    }
    let cancelled = false;
    const base = apiBase(apiUrl);
    const saved = parseUploadSize(hookForm.getValues(`${name}.value`));
    const nominalWidthMm = saved?.widthMm
      || (Number(product?.unitWidth) > 0 ? Number(product.unitWidth) : null);
    setShapeBusy(true);
    setShapeError('');
    postJson(`${base}public-files/${shapeFileId}/shape-template/`, {
      shapeMode,
      borderMm,
      nominalWidthMm,
      sizeIncludesBorder: includesBorder,
    })
      .then(({ ok, data }) => {
        if (!ok) {
          throw new Error(data.message || 'Could not build the cut shape.');
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const choice = choiceFromShapeResponse(data, String(shapeFileId));
        setShapePreviewUrl(previewFromShapeResponse(data));
        if (!choice) return;
        const current = hookForm.getValues(`${name}.value`);
        const preserved = withPreservedUploadSize(choice, current);
        if (measuringOn) {
          const ratio = measurementAspectRatio(data);
          setAspectRatio(ratio);
          setUnmeasurable(false);
          const existing = parseUploadSize(current);
          const nextSize = existing || (ratio
            ? defaultUploadSize({
              aspectRatio: ratio,
              field: variationField,
              preferredWidthMm: Number(product?.unitWidth) || null,
            })
            : null);
          if (nextSize) {
            preserved.widthMm = nextSize.widthMm;
            preserved.heightMm = nextSize.heightMm;
            setWidth(String(Number(display.toDisplay(nextSize.widthMm).toFixed(4))));
            setHeight(String(Number(display.toDisplay(nextSize.heightMm).toFixed(4))));
          }
        }
        writeValue(shapeChoiceValue(preserved), measuringOn);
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
    includesBorder,
    measuringOn,
    name,
    product?.unitWidth,
    shape.ready,
    shapeFileId,
    shapeMode,
  ]);

  useEffect(() => {
    if (!measuringOn) {
      setMeasureBusy(false);
      setUnmeasurable(false);
      setAspectRatio(null);
      setSizeError('');
      return undefined;
    }
    if (!hasFiles) {
      setWidth('');
      setHeight('');
      setAspectRatio(null);
      setUnmeasurable(false);
      setMeasureBusy(false);
      setSizeError('');
      seenMeasureKey.current = '';
      const current = hookForm.getValues(`${name}.value`);
      if (current) writeValue('', true);
      return undefined;
    }
    if (shape.ready) return undefined;
    if (measureFileId == null || !variationField?.id) return undefined;
    const measureKey = `${measureFileId}:${includesBorder ? 1 : 0}`;
    if (seenMeasureKey.current === measureKey && parseUploadSize(hookForm.getValues(`${name}.value`))) {
      return undefined;
    }
    let cancelled = false;
    const base = apiBase(apiUrl);
    const saved = parseUploadSize(hookForm.getValues(`${name}.value`));
    setMeasureBusy(true);
    postJson(`${base}variation-fields/${variationField.id}/measure-artwork/`, {
      fileId: String(measureFileId),
      sizeIncludesBorder: includesBorder,
      nominalWidthMm: saved?.widthMm
        || (Number(product?.unitWidth) > 0 ? Number(product.unitWidth) : null),
    })
      .then(({ ok, status, data }) => {
        if (cancelled) return;
        seenMeasureKey.current = measureKey;
        if (!ok) {
          if (isUnmeasurableResponse(status, data)) {
            setUnmeasurable(true);
            setAspectRatio(null);
            const existing = parseUploadSize(hookForm.getValues(`${name}.value`));
            if (existing) {
              setWidth(String(Number(display.toDisplay(existing.widthMm).toFixed(4))));
              setHeight(String(Number(display.toDisplay(existing.heightMm).toFixed(4))));
            }
            return;
          }
          throw new Error(data.message || 'Could not measure this artwork.');
        }
        const ratio = measurementAspectRatio(data);
        setUnmeasurable(false);
        setAspectRatio(ratio);
        const existing = parseUploadSize(hookForm.getValues(`${name}.value`));
        const nextSize = existing || (ratio
          ? defaultUploadSize({
            aspectRatio: ratio,
            field: variationField,
            preferredWidthMm: Number(product?.unitWidth) || null,
          })
          : null);
        if (nextSize) {
          applySize(nextSize.widthMm, nextSize.heightMm);
        }
      })
      .catch((error: any) => {
        if (cancelled) return;
        setUnmeasurable(true);
        setAspectRatio(null);
        setShapeError(error?.message || '');
      })
      .finally(() => {
        if (!cancelled) setMeasureBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    apiUrl,
    hasFiles,
    includesBorder,
    measureFileId,
    measuringOn,
    name,
    product?.unitWidth,
    shape.ready,
    variationField?.id,
  ]);

  useEffect(() => {
    if (!measuringOn) return;
    const saved = parseUploadSize(hookForm.getValues(`${name}.value`));
    if (saved) {
      if (!widthRef.current) {
        setWidth(String(Number(display.toDisplay(saved.widthMm).toFixed(4))));
      }
      if (!heightRef.current) {
        setHeight(String(Number(display.toDisplay(saved.heightMm).toFixed(4))));
      }
    }
  }, [hookForm, measuringOn, name, hasFiles]);

  function handleUploadSuccess(fs: any) {
    seenMeasureKey.current = '';
    if (_allowFileMultiple) {
      append(fs);
    } else {
      if (hasFiles) remove(0);
      append(fs);
    }
  }

  const commitSize = (axis: 'width' | 'height', rawWidth: string, rawHeight: string) => {
    const displayWidth = Number(rawWidth);
    const displayHeight = Number(rawHeight);
    if (!(displayWidth > 0) || !(displayHeight > 0)) {
      setSizeError('Enter a width and height in millimetres for this upload.');
      return;
    }
    const fitted = fitUploadSize({
      widthMm: display.toMm(displayWidth),
      heightMm: display.toMm(displayHeight),
      changed: axis,
      lock: ratioLocked,
      aspectRatio,
      stepMm: variationField.areaStep,
      ...bounds,
    });
    applySize(fitted.widthMm, fitted.heightMm);
  };

  const updateSize = (axis: 'width' | 'height', raw: string) => {
    if (raw !== '' && !/^\d*\.?\d*$/.test(raw)) return;
    if (axis === 'width') {
      setWidth(raw);
      widthRef.current = raw;
    } else {
      setHeight(raw);
      heightRef.current = raw;
    }
    const typed = Number(raw);
    if (!(typed > 0) || !ratioLocked || !aspectRatio) return;
    if (axis === 'width') {
      const nextHeight = display.toDisplay(display.toMm(typed) / aspectRatio);
      const text = String(Number(nextHeight.toFixed(4)));
      setHeight(text);
      heightRef.current = text;
    } else {
      const nextWidth = display.toDisplay(display.toMm(typed) * aspectRatio);
      const text = String(Number(nextWidth.toFixed(4)));
      setWidth(text);
      widthRef.current = text;
    }
  };

  const savedSize = parseUploadSize(hookForm.watch(`${name}.value`));
  const previewSize = savedSize || (
    Number(width) > 0 && Number(height) > 0
      ? { widthMm: display.toMm(Number(width)), heightMm: display.toMm(Number(height)) }
      : null
  );
  const widthDisplay = width;
  const heightDisplay = height;
  const step = stepInDisplayUnit(variationField.areaStep, display.modality, display.areaUnit);
  const showSize = measuringOn && hasFiles;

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
                  <div className='merchi-shape-template-preview-frame'>
                    <img alt='Cut shape preview' src={shapePreviewUrl} />
                    {previewSize ? (
                      <>
                        <span className='merchi-shape-dimension merchi-shape-dimension-width'>
                          {`${formatMm(previewSize.widthMm)} mm`}
                        </span>
                        <span className='merchi-shape-dimension merchi-shape-dimension-height'>
                          {`${formatMm(previewSize.heightMm)} mm`}
                        </span>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}
      {showSize ? (
        <div className='merchi-upload-size'>
          {measureBusy ? (
            <div className='merchi-shape-template-loading'>
              <CgSpinner className='animate_spin' aria-hidden='true' />
              <span>Measuring artwork…</span>
            </div>
          ) : null}
          {unmeasurable ? (
            <p className='merchi-shape-template-note'>
              This file cannot be measured. Enter width and height manually.
            </p>
          ) : null}
          {ratioLocked ? (
            <p className='merchi-upload-size-lock'>Aspect ratio locked to the artwork</p>
          ) : null}
          <div className='merchi-upload-size-fields'>
            <label>
              <span>Width ({display.unit})</span>
              <input
                className={classNameInput || 'form-control'}
                type='text'
                inputMode='decimal'
                disabled={disabled}
                aria-label={`${variationField.name || 'Upload'} width`}
                value={widthDisplay}
                step={step}
                onChange={(event) => updateSize('width', event.target.value)}
                onBlur={() => commitSize('width', widthRef.current, heightRef.current)}
              />
            </label>
            <label>
              <span>Height ({display.unit})</span>
              <input
                className={classNameInput || 'form-control'}
                type='text'
                inputMode='decimal'
                disabled={disabled}
                aria-label={`${variationField.name || 'Upload'} height`}
                value={heightDisplay}
                step={step}
                onChange={(event) => updateSize('height', event.target.value)}
                onBlur={() => commitSize('height', widthRef.current, heightRef.current)}
              />
            </label>
          </div>
          {previewSize ? (
            <p className='merchi-upload-size-summary'>
              {uploadSizeLabel(previewSize.widthMm, previewSize.heightMm)}
            </p>
          ) : null}
          {sizeError ? <div className='text-danger'>{sizeError}</div> : null}
        </div>
      ) : null}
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
