/**
 * Psychometric copy and band interpretations for the Karma Yoga Scale
 * (Navare & Pandey, 2017 / 2022).
 *
 * All Sanskrit terms are stored in NFC-normalized IAST (using ṃ for anusvara).
 */
import type { DimensionId, KarmaYogaBand, SubFactorId } from './scoring'

export const KARMA_YOGA_OVERVIEW: string = [
  'Karma Yoga is a spiritual discipline from the Indian tradition that teaches performing actions rooted in Dharma—the guiding principles of life—rather than personal gain. Derived from the Sanskrit root ‘kṛ’, meaning to do or perform, Karma Yoga is a special technique of performing physical and mental actions that enables excellence in work while transcending self-centered behavior and the continuous cycle of desire and aversion. By aligning actions with Dharma, or universal ethical values, Karma Yoga shifts the focus from ego-centric to Dharma-centric behavior, breaking the cycle of actions that bind individuals to their outcomes. This practice not only fosters spiritual growth and excellence in one’s duties, but also aids in achieving self-transcendence and detachment from limited self-interests, promoting holistic well-being that benefits both the individual and the wider community.',
  'Karma Yoga practice has five dimensions—Manonigraha, Samabuddhi, Phalāśā Tyāga, Svadharma, and Lokasaṃgraha—which the Karma Yoga Scale measures across everyday life and the workplace.',
].join('\n\n')

export const OVERALL_INTERPRETATIONS: Readonly<Record<KarmaYogaBand, string>> = {
  high: 'Your high score in Karma Yoga indicates that you excel in aligning your actions with the guiding principles of Dharma, reflecting a strong commitment to ethical values over personal gain. This score demonstrates your ability to control impulses (Manonigraha), maintain rationality in challenging situations (Samabuddhi), detach from the outcomes of your actions (Phalāśā Tyāga), fulfill your duties in accordance with your innate capabilities and societal roles (Svadharma), and understand your interconnectedness with society and the natural world (Lokasaṃgraha). You likely experience a deep sense of fulfillment and purpose in your actions, contributing positively to both your personal growth and the wider community. This holistic approach not only promotes your own well-being but also supports the well-being of those around you, exemplifying the true spirit of Karma Yoga.',
  moderate: [
    'Your moderate score in Karma Yoga suggests that while you are somewhat aligned with the principles of Dharma, there are areas where your practice could be strengthened. This score indicates that you occasionally manage to control your impulses (Manonigraha) and maintain rationality (Samabuddhi), detach from outcomes (Phalāśā Tyāga), and align your actions with your true self and societal roles (Svadharma). However, these practices might not be consistently applied, especially under stress or in challenging situations. You may also be developing your sense of interconnectedness with the broader community and environment (Lokasaṃgraha), but perhaps not fully realizing the potential impact of your actions on these larger systems.',
    'To enhance your Karma Yoga practice, focus on deepening your understanding and application of each dimension. You could benefit from contemplative practices that enhance impulse control and help maintain focus on ethical principles even during difficult times. Engaging more actively in community service or environmental conservation could also strengthen your sense of Lokasaṃgraha. Regular reflection on how your actions align with your core values and the broader impacts they have could foster a stronger, more consistent adherence to Karma Yoga principles, leading to greater personal and communal well-being.',
  ].join('\n\n'),
  low: [
    'Your low score in Karma Yoga indicates that there is a significant gap between your actions and the principles of Dharma, suggesting that personal gain may often take precedence over ethical values in your decisions. This may manifest as difficulty in controlling impulses (Manonigraha), challenges in maintaining rationality under stress (Samabuddhi), a strong attachment to the outcomes of your actions (Phalāśā Tyāga), and misalignment between your personal duties and your true capabilities or societal roles (Svadharma). Additionally, you might not yet fully perceive your interconnectedness with the larger social and environmental systems (Lokasaṃgraha), which can limit your sense of responsibility towards these systems.',
    'To improve your practice of Karma Yoga, consider exploring ways to integrate its principles more deeply into your daily life. This could involve training to enhance self-discipline and impulse control, such as through meditation or other mindfulness and contemplative practices. Educating yourself about ethical living and actively seeking to understand how your actions impact others can also help. Engaging in activities that promote a connection to your community and the environment might strengthen your sense of Lokasaṃgraha. Reflecting on and realigning your career and personal goals to better suit your innate capabilities and values can bring your actions into closer harmony with the ideals of Karma Yoga, fostering a more fulfilling and balanced life.',
  ].join('\n\n'),
}

export interface DimensionCopy {
  id: DimensionId
  name: string
  iast: string
  english: string
  definition: string
  bands: Readonly<Record<KarmaYogaBand, string>>
}

export const DIMENSION_COPY: Readonly<Record<DimensionId, DimensionCopy>> = {
  MN: {
    id: 'MN',
    name: 'Manonigraha',
    iast: 'Manonigraha',
    english: 'Self-restraint & mind control',
    definition:
      'Manonigraha is the practice of controlling one’s mind to focus on what truly matters. It teaches us to resist urges that might lead us astray, such as the temptation to indulge in unhealthy foods or unnecessary spending. This discipline helps us avoid being swayed by immediate pleasures and maintain concentration, especially at work. Essentially, Manonigraha is about staying true to our deeper values rather than giving in to fleeting desires. By mastering this, we lead a more focused and meaningful life.',
    bands: {
      high: 'Your high score in Manonigraha indicates that you exhibit strong self-control and discipline. You effectively resist various temptations and manage your impulses well. You are not easily swayed by short-term pleasures, such as unhealthy eating, and you avoid overspending on items that aren’t necessary. At work, you maintain a high level of focus and are not easily distracted, helping to enhance your productivity. Overall, your high score demonstrates a growing mastery over your mind, embodying the essence of Manonigraha—staying true to your deeper values rather than yielding to fleeting desires.',
      moderate:
        'Your moderate score in Manonigraha suggests that while you have some level of self-control, there is room for improvement in how you manage temptations and impulses. You may occasionally find yourself giving in to short-term pleasures, such as indulging in unhealthy foods or making impulsive purchases. At work, you might sometimes struggle to maintain focus, which can affect your productivity. This score indicates that while you are able to resist certain distractions, enhancing your discipline could lead to more consistent adherence to your long-term goals. To embody the true spirit of Manonigraha, try aligning your actions with deeper values and not just immediate desires, and strengthen your mind’s control over daily temptations.',
      low: 'Your low score in Manonigraha indicates that you often find it challenging to control impulses and resist temptations. You might frequently indulge in short-term pleasures, such as unhealthy eating habits or impulsive spending on unnecessary items. At work, maintaining focus can be difficult for you, potentially leading to decreased productivity. This score suggests that your actions may be more driven by immediate desires rather than aligned with long-term goals and deeper values. To improve Manonigraha, it would be beneficial to include some anchoring or contemplative practices like mindfulness in your daily routine and develop strategies to enhance your discipline and focus. These efforts can help you achieve a greater balance and fulfillment in your daily life.',
    },
  },
  SB: {
    id: 'SB',
    name: 'Samabuddhi',
    iast: 'Samabuddhi',
    english: 'Equanimity',
    definition:
      'Samabuddhi refers to maintaining a balanced and rational intellect across different life situations. It combines the words ‘Sama’, meaning equal, and ‘Buddhi’, which signifies intellect. This quality involves the ability to remain calm and composed, especially during challenging times, and to make decisions based on fairness rather than impulse or emotion. Essentially, Samabuddhi is about keeping your intellect steady, whether dealing with success or failure, and making choices that align with Dharma—righteous and dutiful actions. It measures how well you handle failures and stress without losing your rationality or equilibrium, aiming for a balanced response regardless of circumstances.',
    bands: {
      high: 'Your high score in Samabuddhi indicates that you possess a strong ability to remain balanced and rational, even in stressful or challenging situations. You are well-equipped to handle failures and setbacks without becoming overly disturbed or pessimistic. This score reflects your capacity to stay composed and maintain a clear, rational approach when making decisions, even under pressure. You successfully avoid rash decisions and can thoughtfully consider various perspectives, helping you navigate through difficulties effectively. Overall, your high Samabuddhi score demonstrates your proficiency in managing emotional disturbances and maintaining intellectual equilibrium, which are crucial for making wise and fair decisions.',
      moderate:
        'Your moderate score in Samabuddhi suggests that while you are capable of maintaining balance and rationality in some stressful situations, there is room for improvement, especially during more challenging circumstances. You may occasionally feel overwhelmed by failures or setbacks, which can impact your decision-making process. This score indicates that you sometimes struggle to remain completely composed and may benefit from developing stronger strategies for managing emotional disturbances. To enhance your Samabuddhi, consider following contemplative or anchoring practices or other stress-reduction techniques that can help you stay calm and focused. By working on these skills, you can improve your ability to approach situations with a steady and rational mindset, making decisions that are more aligned with your long-term goals and values.',
      low: 'Your low score in Samabuddhi indicates that you often find it difficult to maintain emotional and intellectual balance during stressful or challenging situations. This might lead you to react impulsively or make decisions that are not fully thought through, particularly under pressure. You may experience significant disturbance from failures or unfavorable incidents, which can disrupt your ability to think clearly and assess situations rationally. To improve in this area, it would be beneficial to focus on building resilience and emotional regulation skills. Techniques such as deep breathing, meditation, and structured problem-solving can help you enhance your capacity to remain calm and make more balanced decisions. Engaging in regular reflective practices could also aid in developing a more equanimous approach to both personal and professional challenges.',
    },
  },
  PT: {
    id: 'PT',
    name: 'Phalāśā Tyāga',
    iast: 'Phalāśā Tyāga',
    english: 'Detachment from results',
    definition:
      'Phalāśā Tyāga is about letting go of the ego-centric attachment to the outcomes of one’s actions. The term combines ‘Phalāśā’, which means an attachment to the fruits or results, and ‘Tyāga’, meaning renunciation. This practice involves focusing more on the process and duty rather than the rewards or recognition that might come from it. Individuals practicing Phalāśā Tyāga concentrate on the task at hand without getting distracted by what they might gain personally. This shift helps them remain present and committed to their duties, leading to more genuine and effective actions. Essentially, Phalāśā Tyāga is about doing your work because it’s the right thing to do, not just for personal gain.',
    bands: {
      high: 'Your high score in Phalāśā Tyāga indicates a strong ability to focus on the duties and processes of your tasks rather than the rewards or personal benefits that might result from them. This suggests that you are less concerned with what you might gain personally from your work and more invested in performing your responsibilities to the best of your ability. You do not prioritize receiving immediate rewards or recognition, and you are not heavily influenced by ego-centric desires when undertaking tasks. This approach likely helps you maintain a clear focus on the quality of your work, leading to greater fulfillment and effectiveness in your duties. Overall, your high score reflects a commendable level of detachment from the outcomes, allowing you to contribute sincerely and wholeheartedly to your endeavors.',
      moderate:
        'Your moderate score in Phalāśā Tyāga suggests that while you can sometimes focus on the process and duties of your tasks, there are occasions when you might still seek personal gain or recognition. This indicates a balance between being duty-driven and outcome-focused, but it may sometimes hinder your ability to fully engage with your work without considering what you will receive in return. To enhance your practice of Phalāśā Tyāga, you could benefit from consciously shifting your attention away from the rewards and focusing more on the intrinsic value and satisfaction derived from performing your tasks well.',
      low: 'Your low score in Phalāśā Tyāga indicates a significant focus on the outcomes and rewards of your actions, which suggests that personal gain heavily influences your work motivations. This orientation may prevent you from fully engaging with the essence and process of your tasks, potentially diminishing both the quality and personal satisfaction of your work. To foster a better balance, aim to appreciate the process itself and the skills you develop along the way. Set goals that prioritize effort and the quality of execution. Practicing gratitude for the opportunity to contribute and reflecting on how your work impacts others can shift your perspective from self-serving rewards to a more fulfilling, duty-driven approach.',
    },
  },
  SV: {
    id: 'SV',
    name: 'Svadharma',
    iast: 'Svadharma',
    english: 'Duty & personal calling',
    definition:
      'Svadharma is about aligning your actions with your true nature and the roles you play in life. It refers to fulfilling duties that resonate with your innate abilities and the ethical standards of your chosen profession. This concept encourages you to find work that not only fits your skills but also brings intrinsic joy and meaning to your life. Svadharma is deeply personal and varies for each individual, reflecting the unique contributions one can make in their social and professional spheres. By engaging in activities that align with one’s Svadharma, a person experiences a profound connection to their work, leading to a sense of purpose and fulfillment. This alignment ensures that your actions not only support personal growth but also contribute positively to the broader community.',
    bands: {
      high: 'Your high score in Svadharma indicates that you have successfully aligned your work with your personal values and capabilities. It shows that you find deep joy and meaning in your tasks, suggesting that your profession resonates well with your innate dispositions and life’s purposes. This alignment energizes your spirit and enhances your sense of fulfillment from daily activities. Your work not only satisfies personal ambitions but also contributes meaningfully to the larger community. This score reflects your ability to integrate your professional role seamlessly with your personal identity and ethical values, leading to a harmonious and fulfilling career and life.',
      moderate:
        'Your moderate score in Svadharma suggests that while you find some alignment between your work and your personal values, there may be areas where this connection could be strengthened. You likely experience moments of joy and fulfillment in your job, but these might not be consistent. This indicates that while your profession partially matches your innate abilities and ethical values, there might be aspects of your work that do not fully resonate with your true nature or life goals. To enhance your alignment with Svadharma, consider exploring deeper into what truly motivates you and how your current role aligns with those motivations. Seek opportunities within or outside your current position that better match your skills and passions, potentially through additional training, new projects, or even a role change. Reflecting on what aspects of your work are most meaningful and finding ways to increase those elements can lead to greater satisfaction and a higher sense of purpose in your career.',
      low: 'Your low score in Svadharma indicates that there is a significant disconnect between your personal values, innate abilities, and your current work. It seems that your job may not be fulfilling or energizing you as it ideally should. This disconnection might lead to a lack of joy and meaning in your daily tasks, making it challenging to find motivation and satisfaction in your work. To improve your alignment with Svadharma, start by reassessing your career and personal goals. Consider what truly interests you, what skills you naturally excel at, and how these can be incorporated into your professional life. Exploring career or professional development opportunities could also be beneficial. It might be helpful to look for roles or projects that align more closely with what you find important and fulfilling. Making these adjustments can help bridge the gap between your personal values and your professional life, enhancing overall life satisfaction and work engagement.',
    },
  },
  LS: {
    id: 'LS',
    name: 'Lokasaṃgraha',
    iast: 'Lokasaṃgraha',
    english: 'Welfare of all',
    definition:
      'Lokasaṃgraha refers to recognizing and nurturing the interconnectedness and interdependence between oneself and the larger social and natural world. The term combines ‘Loka’, meaning society or the cosmic system, and ‘Saṃgraha’, which involves gathering, protecting, and nourishing. Practicing Lokasaṃgraha means understanding how individual actions impact society and nature and vice versa. This understanding leads to a sense of responsibility towards maintaining and enhancing the well-being of the universal system. As individuals develop a universe-centric perspective, their actions become more consciously directed towards contributing positively to both social harmony and environmental sustainability. This dimension assesses one’s commitment to being an integral, responsible part of the wider world, actively participating in its preservation and prosperity.',
    bands: {
      high: 'Your high score in Lokasaṃgraha indicates that you have a strong awareness of your connection to both society and the natural environment. You recognize that your actions have a significant impact on the larger social and ecological systems and feel a deep sense of responsibility towards these systems. This awareness drives you to act in ways that contribute positively to the well-being of people, animals, and the environment as a whole. You likely engage in and promote practices that support sustainability and social responsibility, influencing others around you to do the same. Your score reflects a well-developed understanding of interdependence among all living beings and a commitment to actions that benefit the broader community and natural world.',
      moderate:
        'Your moderate score in Lokasaṃgraha suggests that while you have some awareness of your interconnectedness with society and the natural environment, there may be scope for deeper understanding and more consistent action in this area. You recognize the impact of your actions on the larger systems to some extent and feel a certain level of responsibility towards societal and environmental well-being. However, your engagement in practices that promote sustainability and social responsibility may not be fully consistent or as impactful as it could be. To enhance your score and deepen your commitment to Lokasaṃgraha, reflect on how your daily activities affect the environment and society. Engaging more frequently in community service or environmental conservation projects could also strengthen your sense of interconnectedness and responsibility. Reflecting on how you can make more substantial contributions to the well-being of the larger system could further develop your practice of Lokasaṃgraha.',
      low: 'Your low score in Lokasaṃgraha indicates a limited recognition of your interconnectedness with the wider society and natural environment. You may not fully perceive the impact of your actions on these larger systems, and your sense of responsibility towards them might be underdeveloped. This can lead to less involvement in activities that promote societal and environmental well-being. To improve in this dimension, consider exploring opportunities to learn about the effects of individual behaviors on both social and environmental levels. Participating in community and environmental initiatives can be a practical way to experience and understand the real-world implications of collective human actions. Reflecting on your daily habits and considering sustainable practices in your lifestyle can also help cultivate a greater sense of responsibility and a more active role in fostering the health of the planet and your community.',
    },
  },
}

export interface SubFactorCopy {
  id: SubFactorId
  name: string
  description: string
}

export const SUB_FACTOR_COPY: Readonly<Record<SubFactorId, SubFactorCopy>> = {
  MN1: {
    id: 'MN1',
    name: 'Resistance for temptations',
    description:
      'Identifying temptations toward sensual pleasures (such as food, drink, or other indulgences) that can harm oneself or one’s surroundings, and resisting them.',
  },
  MN2: {
    id: 'MN2',
    name: 'Impulse Control',
    description:
      'Applying inner strength and self-restraint to control impulses and temptations when they arise.',
  },
  MN3: {
    id: 'MN3',
    name: 'Desire Rumination',
    description:
      'Dwelling on sensual pleasures after indulgence or when a temptation cannot be fulfilled; higher scores reflect less rumination.',
  },
  MN4: {
    id: 'MN4',
    name: 'Distractions at work',
    description:
      'Lack of focus at work caused by a wandering mind; higher scores reflect stronger focus and fewer distractions.',
  },
  SB1: {
    id: 'SB1',
    name: 'Failure Handling in Life',
    description:
      'How steadily and equanimously one handles unfavorable incidents and failures in everyday life.',
  },
  SB2: {
    id: 'SB2',
    name: 'Failure at Work',
    description:
      'How calmly one faces setbacks and missed targets at the workplace without excessive frustration.',
  },
  SB3: {
    id: 'SB3',
    name: 'Decision Making in Extreme Situations',
    description:
      'The ability to preserve clear, rational decision-making during stressful or extreme situations in life and at work.',
  },
  PT1: {
    id: 'PT1',
    name: 'Process Orientation',
    description:
      'Giving greater importance and attention to the process of one’s work than to its outcome.',
  },
  PT2: {
    id: 'PT2',
    name: 'Attachment to Outcome',
    description:
      'Attachment to the fruits, rewards, or recognition of one’s actions; higher scores reflect greater detachment from outcomes.',
  },
  PT3: {
    id: 'PT3',
    name: 'Ego-centric Desire of Outcome',
    description:
      'Desire for self-centered personal gain from one’s actions; higher scores reflect lower ego-centric motivation.',
  },
  SV1: {
    id: 'SV1',
    name: 'Svadharma',
    description:
      'Performing work aligned with one’s innate aptitude and values, finding meaning, purpose, and intrinsic joy in it.',
  },
  LS1: {
    id: 'LS1',
    name: 'Interconnectedness',
    description: 'A felt sense of connection between oneself and the larger social system.',
  },
  LS2: {
    id: 'LS2',
    name: 'Interdependence',
    description:
      'Recognizing the mutual dependence between oneself, all living beings, and the natural environment.',
  },
  LS3: {
    id: 'LS3',
    name: 'Sense of Responsibility',
    description:
      'A sense of responsibility to contribute positively to both the social and natural systems.',
  },
}
