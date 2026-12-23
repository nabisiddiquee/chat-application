import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface SendMessageRequest {
  receiverId: number;
  content: string;
}

export interface MessageResponse {
  id: number;
  senderId: number;
  senderName?: string;
  senderEmail?: string;
  receiverId: number;
  receiverName?: string;
  receiverEmail?: string;
  content: string;
  messageType?: 'TEXT' | 'FILE';
  sentAt?: string;
  createdAt?: string;
  read?: boolean;
  readStatus?: boolean;
  deliveredStatus?: boolean;

  fileOriginalName?: string;
  fileStoredName?: string;
  fileContentType?: string;
  fileSize?: number;
}

@Injectable({
  providedIn: 'root'
})
export class MessageService {
  private readonly apiUrl = `${environment.apiBaseUrl}/messages`;

  constructor(private http: HttpClient) { }

  getConversation(receiverId: number): Observable<MessageResponse[]> {
    return this.http.get<MessageResponse[]>(`${this.apiUrl}/${receiverId}`);
  }

  sendMessage(request: SendMessageRequest): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(this.apiUrl, request);
  }

  sendFileMessages(receiverId: number, files: File[], content: string): Observable<MessageResponse[]> {
    const formData = new FormData();
    formData.append('receiverId', String(receiverId));
    files.forEach((file) => formData.append('files', file));
    formData.append('content', content || '');

    return this.http.post<MessageResponse[]>(`${this.apiUrl}/files`, formData);
  }

  viewFile(fileName: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/files/view/${fileName}`, {
      responseType: 'blob'
    });
  }

  downloadFile(fileName: string): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/files/download/${fileName}`, {
      responseType: 'blob'
    });
  }

  markMessagesAsRead(senderId: number): Observable<string> {
    return this.http.put(`${this.apiUrl}/read/${senderId}`, null, {
      responseType: 'text'
    });
  }
}