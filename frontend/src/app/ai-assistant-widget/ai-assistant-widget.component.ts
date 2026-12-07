/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { MatIconModule } from '@angular/material/icon'

import { AiAssistantService, type AssistantProduct } from '../Services/ai-assistant.service'

interface AssistantMessage {
  role: 'assistant' | 'user'
  content: string
  products?: AssistantProduct[]
}

@Component({
  standalone: true,
  selector: 'app-ai-assistant-widget',
  templateUrl: './ai-assistant-widget.component.html',
  styleUrls: ['./ai-assistant-widget.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatIconModule]
})
export class AiAssistantWidgetComponent {
  private readonly assistant = inject(AiAssistantService)

  readonly isOpen = signal(false)
  readonly sending = signal(false)
  readonly question = signal('')
  readonly messages = signal<AssistantMessage[]>([
    {
      role: 'assistant',
      content: 'Hi! Ask me about Juice Shop products and prices.'
    }
  ])

  toggle () {
    this.isOpen.update(open => !open)
  }

  send () {
    const question = this.question().trim()
    if (!question || this.sending()) return

    this.messages.update(messages => [...messages, { role: 'user', content: question }])
    this.question.set('')
    this.sending.set(true)

    this.assistant.ask(question).subscribe({
      next: (response) => {
        this.messages.update(messages => [
          ...messages,
          { role: 'assistant', content: response.answer, products: response.products }
        ])
        this.sending.set(false)
      },
      error: () => {
        this.messages.update(messages => [
          ...messages,
          {
            role: 'assistant',
            content: 'The assistant is unavailable. Please check that it is running and try again.'
          }
        ])
        this.sending.set(false)
      }
    })
  }

  onEnter (event: KeyboardEvent) {
    if (!event.shiftKey) {
      event.preventDefault()
      this.send()
    }
  }
}
