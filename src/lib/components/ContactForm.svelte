<script lang="ts">
	import { onMount } from 'svelte';
	import { PUBLIC_TURNSTILE_SITE_KEY } from '$app/env/public';
	import { showModal } from './store';

	type Turnstile = {
		render: (el: HTMLElement, options: Record<string, unknown>) => string;
		reset: (id: string) => void;
	};

	const empty = () => ({ name: '', email: '', tel: '', content: '', hear: '', homepage: '' });
	const turnstileFailed =
		'The spam check could not load. Please refresh the page or disable your ad blocker for this site.';
	let objToSend = $state(empty());
	let startedAt = 0;
	let turnstileToken = '';
	let widgetId: string | undefined;
	let container: HTMLElement | undefined;
	let errorMessage = $state('');
	let sending = $state(false);

	const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

	const renderWidget = () => {
		const ts = turnstile();
		if (!ts || !container || widgetId !== undefined) return;
		widgetId = ts.render(container, {
			sitekey: PUBLIC_TURNSTILE_SITE_KEY,
			callback: (token: string) => {
				turnstileToken = token;
				errorMessage = '';
			},
			'expired-callback': () => (turnstileToken = ''),
			'error-callback': () => {
				turnstileToken = '';
				errorMessage = turnstileFailed;
				return true;
			}
		});
	};

	onMount(() => {
		startedAt = Date.now();
	});

	const sendForm = async (event: SubmitEvent) => {
		event.preventDefault();
		if (!turnstileToken) {
			if (errorMessage !== turnstileFailed) {
				errorMessage = 'Please wait for the spam check to finish, then try again.';
			}
			return;
		}
		errorMessage = '';
		sending = true;
		try {
			const resp = await fetch('/api/contact', {
				method: 'POST',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ ...objToSend, startedAt, turnstileToken })
			});

			if (resp.ok) {
				objToSend = empty();
				startedAt = Date.now();
				$showModal = true;
			} else {
				errorMessage = 'Sorry, your message could not be sent. Please try again.';
			}
		} catch (error) {
			console.log(error);
			errorMessage = 'Sorry, your message could not be sent. Please try again.';
		} finally {
			sending = false;
			turnstileToken = '';
			if (widgetId !== undefined) turnstile()?.reset(widgetId);
		}
	};
</script>

<svelte:head>
	<script
		src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
		async
		defer
		onload={renderWidget}
		onerror={() => (errorMessage = turnstileFailed)}
	></script>
</svelte:head>

<form onsubmit={sendForm}>
	<label for="name">Your name</label>
	<input id="name" name="name" type="text" placeholder="full name" required maxlength="100" bind:value={objToSend.name} />
	<label for="email">Your email</label>
	<input id="email" name="email" type="email" placeholder="email" required maxlength="200" bind:value={objToSend.email} class="text-black!"/>
	<label for="phone">Your phone</label>
	<input id="phone" name="phone" type="tel" placeholder="telephone number" required maxlength="200" bind:value={objToSend.tel} />
	<label for="content">Your message</label>
	<textarea id="content" name="content" rows="5" placeholder="message" required maxlength="3000" bind:value={objToSend.content}></textarea>
	<label for="hear">How did you find us (word of mouth?, volunteer or other website?, google search?)</label>
	<input id="hear" name="hear" required maxlength="200" bind:value={objToSend.hear} />
	<div class="hp" aria-hidden="true">
		<label for="homepage">Leave this field empty</label>
		<input id="homepage" name="homepage" type="text" tabindex="-1" autocomplete="off" bind:value={objToSend.homepage} />
	</div>
	<div
		{@attach (el) => {
			container = el;
			renderWidget();
		}}
	></div>
	{#if errorMessage}
		<p role="alert" class="error">{errorMessage}</p>
	{/if}
	<button type="submit" id="send-button" disabled={sending} class="bg-gray-lighter! hover:bg-brand! font-semibold!">Send</button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	input,
	button,
	textarea {
		font-family: 'Jomolhari', Cambria, Cochin, Georgia, Times, 'Times New Roman', serif;
	}
	input, textarea {
		color: var(--gray-dark) !important;
		font-size: 1.2rem !important;
	}
	.hp {
		position: absolute;
		left: -10000px;
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
	.error {
		color: #b91c1c;
	}
	#send-button {
		cursor: pointer;
		transition: all 0.3s ease-in-out;
		background-color: var(--gray-brand) !important;
		color: var(--gray-dark) !important;
		padding: 1rem !important;
		margin-top: 1rem !important;
		text-transform: uppercase !important;
	}
</style>
