import { ClientDocumentType } from './client.entity';
import {
  collapseSpaces,
  formatDocumentDisplay,
  normalizeDigits,
  normalizeDocument,
  normalizeEmail,
  normalizeInstagram,
  normalizeTextKey,
} from './commercial-normalization';

describe('commercial-normalization', () => {
  it('normaliza textos, acentos y espacios', () => {
    expect(collapseSpaces('  Sofía   Delgado  ')).toBe('Sofía Delgado');
    expect(normalizeTextKey('  Sofía   Delgado ')).toBe('sofia delgado');
  });

  it('normaliza documentos opcionales y su visualización', () => {
    expect(normalizeDocument(ClientDocumentType.V, '24.819.302')).toBe(
      'V-24819302',
    );
    expect(normalizeDocument(ClientDocumentType.J, '40192831-0')).toBe(
      'J-401928310',
    );
    expect(normalizeDocument(ClientDocumentType.V, '   ')).toBeNull();
    expect(formatDocumentDisplay(ClientDocumentType.V, '24.819.302')).toBe(
      'V-24.819.302',
    );
    expect(formatDocumentDisplay(ClientDocumentType.V, 'V-24.819.302')).toBe(
      'V-24.819.302',
    );
    expect(formatDocumentDisplay(ClientDocumentType.OTHER, 'EXT-99')).toBe(
      'EXT-99',
    );
  });

  it('normaliza teléfonos, Instagram y correo electrónico', () => {
    expect(normalizeDigits('+58 (412) 555-0192')).toBe('584125550192');
    expect(normalizeDigits('---')).toBeNull();
    expect(normalizeInstagram('  @@vale mendoza ')).toBe('@valemendoza');
    expect(normalizeInstagram('valemendoza')).toBe('@valemendoza');
    expect(normalizeEmail('  Valeria@Correo.COM  ')).toBe('valeria@correo.com');
  });
});
